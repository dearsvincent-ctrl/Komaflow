"""Compare pan and zoom sampling before considering a GPU painter. No production GPU code."""
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread

with sync_playwright() as pw:
    server=ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler)
    Thread(target=server.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
    page=browser.new_page()
    page.goto(f'http://127.0.0.1:{server.server_port}/docs/')
    print(page.evaluate("""async()=>{
      const w=1280,h=720;
      const src=new OffscreenCanvas(1920,1080), ink=src.getContext('2d');
      ink.fillStyle='#f4eadd';
      ink.fillRect(0,0,src.width,src.height);
      ink.fillStyle='#14171e';
      for(let i=1;i<240;i++) ink.fillRect(8*i,i,2+i%4,820);
      const canvas=document.createElement('canvas');
      canvas.width=w; canvas.height=h;
      const original=canvas.getContext('2d',{alpha:false});
      const output=new OffscreenCanvas(w,h);
      const gl=output.getContext('webgl2',{alpha:false,antialias:false});
      const gpu=!!(await navigator.gpu?.requestAdapter());
      if(!gl)return {webgl2:false,gpu};
      const program=gl.createProgram();
      function shader(type,text){
        const s=gl.createShader(type);
        gl.shaderSource(s,'#version 300 es\\n'+text);
        gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
        gl.attachShader(program,s);
      }
      shader(gl.VERTEX_SHADER,'void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}');
      shader(gl.FRAGMENT_SHADER,'precision highp float; uniform sampler2D art; uniform vec3 move; out vec4 pixel; void main(){vec2 size=vec2(1280.,720.);pixel=texture(art,((gl_FragCoord.xy-move.xy)/size-.5)/move.z+.5);}');
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);
      const motion=gl.getUniformLocation(program,'move');
      const result=[];
      for(const ctx of [original,new OffscreenCanvas(w,h).getContext('2d',{alpha:false})]){
        const t=performance.now();
        for(let i=0;i<24;i++){
          const z=1.05+i*.006;
          ctx.setTransform(z,0,0,z,640+i*.7,360-i*.5);
          ctx.drawImage(src,-640,-360,w,h);
        }
        const data=ctx.getImageData(0,0,w,h).data;
        result.push({ms:performance.now()-t,data});
      }
      const start=performance.now();
      for(let i=0;i<24;i++){
        gl.uniform3f(motion,i*.7,-i*.5,1.05+i*.006);
        gl.drawArrays(gl.TRIANGLES,0,3);
      }
      const data=new Uint8Array(w*h*4);
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
      result.push({ms:performance.now()-start,data});
      if(gl.getError())throw Error('WebGL draw failed');
      return {webgpu:gpu,results:result.map(({ms,data})=>{
        let pixels=0,max=0;
        for(let j=0;j<data.length;j+=4){
          const delta=Math.max(...[0,1,2].map(k=>Math.abs(result[0].data[j+k]-data[j+k])));
          if(delta)pixels++;
          max=Math.max(max,delta);
        }
        return {ms,pixels,max};
      })};
    }"""))
    browser.close()
    server.shutdown()

import { ShaderMaterial } from "three";

// All finishes share positions, pick geometry and depth. The moving highlight
// settles after a selection. No motion loop or signal derived from record data.
export function skinMaterial() {
  return new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {finish:{value:0}, sweep:{value:1}, layered:{value:false}},
    vertexShader: `
      varying vec3 N, V, P;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position,1.);
        N = normalMatrix * normal;
        V = -mv.xyz;
        P = (modelMatrix * vec4(position,1.)).xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 N, V, P;
      uniform float finish, sweep;
      uniform bool layered;
      void main(){
        vec3 n=normalize(N), eye=normalize(V);
        float facing=max(dot(n,eye),0.);
        float rim=pow(max(0.,1.-facing),2.);
        vec3 key=normalize(vec3(-.58,.72,.55));
        float diffuse=.5+.5*dot(n,key);
        float gloss=pow(max(dot(n,normalize(eye+key)),0.),18.);
        float edge=smoothstep(.45,1.,dot(n,normalize(vec3(.85,.35,.18))));
        float h=P.y+.024*sin(P.x*17.+P.y*5.)+.06*P.z;
        float line=h*62.;
        float width=max(fwidth(line),.001);
        float contour=(1.-smoothstep(.03,.04+width,abs(fract(line)-.5)))*(1.-smoothstep(.42,.9,width));
        float wave=1.-smoothstep(0.,.17,abs(h-mix(-.4,2.15,sweep)));
        vec3 ice=vec3(.51,1.,.98);
        vec3 c;
        float alpha=.96;
        if(finish<.5){
          c=mix(vec3(.075,.16,.39),vec3(.48,.92,.99),diffuse*diffuse);
          c+=vec3(.26,.15,.46)*edge+ice*(.73*rim+.42*gloss+.11*contour);
        }else if(finish<1.5){
          c=mix(vec3(.035,.065,.24),vec3(.42,.35,.93),diffuse);
          c+=ice*(.75*rim+.54*contour+.15*edge);
          alpha=.63+.36*rim;
        }else{
          c=mix(vec3(.19,.22,.36),vec3(1.,.96,.87),smoothstep(.18,1.,diffuse));
          c+=vec3(.34,.39,.54)*edge+.25*gloss+.28*rim;
        }
        c+=wave*ice*.23;
        if(layered) alpha=.13+.62*rim;
        gl_FragColor=vec4(c,alpha);
      }`
  });
}

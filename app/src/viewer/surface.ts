import { ShaderMaterial } from "three";

// All finishes share positions, pick geometry and depth. The moving highlight
// settles after a selection. No motion loop or signal derived from record data.
export function skinMaterial() {
  return new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {finish:{value:0}, sweep:{value:1}, reveal:{value:0}},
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
      uniform float reveal;
      void main(){
        vec3 n=normalize(N), eye=normalize(V);
        float facing=max(dot(n,eye),0.);
        float rim=pow(max(0.,1.-facing),2.);
        vec3 key=normalize(vec3(-.58,.72,.55));
        float diffuse=.5+.5*dot(n,key);
        float gloss=pow(max(dot(n,normalize(eye+key)),0.),18.);
        float edge=smoothstep(.45,1.,dot(n,normalize(vec3(.85,.35,.18))));
        float h=P.y+.045*sin(P.x*13.+P.y*5.)+.17*P.z;
        float line=h*42.;
        float width=max(fwidth(line),.001);
        float contour=(1.-smoothstep(.03,.04+width,abs(fract(line)-.5)))*(1.-smoothstep(.42,.9,width));
        float wave=1.-smoothstep(0.,.17,abs(h-mix(-.4,2.15,sweep)));
        vec3 ice=vec3(.51,1.,.98);
        vec3 c;
        float alpha=1.;
        if(finish<.5){
          // Broad studio panels, a narrow secondary bounce and a grazing
          // highlight. Keep the centre quiet so marks stay distinct.
          float sky=smoothstep(-.6,.92,n.y-.4*n.x);
          float strip=exp(-16.*pow(abs(n.x+.57-.21*n.y),2.));
          float fill=smoothstep(.12,.96,n.x+.22*n.y);
          float sheen=pow(max(0.,dot(n,normalize(vec3(-.24,.52,.82)))),9.);
          c=mix(vec3(.075,.14,.29),vec3(.26,.55,.69),diffuse);
          c+=vec3(.18,.23,.26)*sky+vec3(.13,.20,.19)*strip;
          c+=vec3(.38,.22,.46)*fill+vec3(.17,.15,.13)*sheen;
          c+=mix(vec3(.38,.65,.8),ice,sky)*(.67*rim);
          // Roll off specular highlights without clipping the collar and fingers.
          vec3 excess=max(c-.78,vec3(0.));
          c=min(c,vec3(.78))+.22*(1.-exp(-excess/.22));
        }else if(finish<1.5){
          c=mix(vec3(.035,.065,.24),vec3(.42,.35,.93),diffuse);
          c+=ice*(.75*rim+.54*contour+.15*edge);
          alpha=.9+.1*rim;
        }else{
          c=mix(vec3(.19,.22,.36),vec3(1.,.96,.87),smoothstep(.18,1.,diffuse));
          c+=vec3(.34,.39,.54)*edge+.25*gloss+.28*rim;
        }
        c+=wave*ice*.23;
        // Preserve a narrow silhouette while opening the centre to deeper layers.
        float veil=.21+.55*rim+.06*gloss;
        c=mix(c,c*.74+ice*.21,reveal);
        alpha=mix(alpha,veil,reveal);
        gl_FragColor=vec4(c,alpha);
      }`
  });
}

import * as T from 'three'
import { common, muscleShader, faceShader } from './tissues.js'
const groups = [
  [],
  ['chest_muscles'],
  ['abdominal_muscles'],
  ['quadriceps', 'hamstrings', 'adductors'],
  ['forearm_muscles', 'upper_arm_muscles'],
  ['shin_muscles', 'calf'],
  ['gluteal', 'intercostals', 'rotator_cuff'],
  ['deltoid'],
  ['hand_muscles', 'foot_muscles'],
  ['trapezius', 'back_muscles'],
  ['neck_muscles'],
]
export function material(item, female = false, box, lit = false) {
  const base = item.key.replace(/_[lr]$/, '')
  const color =
    item.color ||
    (base.startsWith('vein') || base.startsWith('vena')
      ? '#3777e8'
      : colors[base] || palettes[item.system])
  const face = base === 'face',
    muscle = !face && item.system === 'muscles'
  const brain = base === 'brain' || base === 'cerebellum'
  const iris = base === 'iris'
  const mat = new T.ShaderMaterial({
    uniforms: {
      fade: { value: 1 },
      pigment: { value: new T.Color(color) },
      chosen: { value: 0 },
      joint: { value: +(item.system === 'joints') },
      group: {
        value: Math.max(
          0,
          groups.findIndex((arr) => arr.includes(base)),
        ),
      },
      lower: { value: box?.min.y || 0 },
      upper: { value: box?.max.y || 1 },
      female: { value: +female },
      crown: { value: female ? 1.62 : 1.719 },
      zone: { value: 0 },
      windowOpen: { value: 0 },
      ambient: { value: 1 },
    },
    defines: {
      ...(lit ? { LIGHT_MAP: 1 } : {}),
      ...(face ? { FACE: 1 } : {}),
      ...(brain ? { CORTEX: 1 } : {}),
      ...(iris ? { IRIS: 1 } : {}),
      ...(muscle ? { FIBRES: 1 } : {}),
    },
    vertexShader: `varying vec2 tex;varying vec3 n,p,v,local;varying float ao;
      uniform float crown,female;
      #ifdef LIGHT_MAP
      attribute float shade;
      #endif
      void main(){
        ao=1.;
        #ifdef LIGHT_MAP
        ao=shade;
        #endif
        tex=uv;local=position;p=(modelMatrix*vec4(position,1.)).xyz;n=normalMatrix*normal;
        vec3 point=position;
        #ifdef LINING
          float z=p.z*1000.+mix(22.,9.,female);
          float y=(crown-p.y)*1000.-mix(68.,56.,female)+.115*z;
          float d=max((length(vec2(z/mix(81.,69.,female),y/mix(52.,41.,female)))-1.)*60.,36.-abs(p.x)*1000.);
          float lip=smoothstep(-3.6,.3,d);
          point.x*=.43+.55*lip;
          point.y-=.0008;
          tex.x=lip;tex.y=d;
        #endif
        vec4 mv=modelViewMatrix*vec4(point,1.);v=mv.xyz;gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `varying vec2 tex;varying vec3 n,p,v,local;varying float ao;
    uniform vec3 pigment;uniform float zone,fade,chosen,joint,female,lower,upper,crown,windowOpen,ambient;
    uniform int group;
    ${common}
    #ifdef FIBRES
    ${muscleShader}
    #endif
    #ifdef FACE
    float windowDistance(vec3 q){
      float z=q.z+mix(22.,9.,female);
      float y=q.y-mix(68.,56.,female)+.115*z;
      float size=length(vec2(z/mix(81.,69.,female),y/mix(52.,41.,female)));
      return max((size-1.)*60.,(36.-q.x)*.95);
    }
    ${faceShader}
    #endif
    void main(){
      vec3 N=normalize(n);
      float h=0., shine=1.;
      vec3 c=pigment;
      float occ=mix(1.,.24+.76*ao,ambient);
      #ifdef LINING
        if(tex.y>.32||(crown-p.y)>.132)discard;
        c=mix(vec3(.062,.008,.007),vec3(.19,.041,.028),tex.x);
        shine=.12;
      #endif
      #ifdef BASEFILL
        float fibre=ridge((abs(p.x)+.42*p.z-.19*p.y)*2310.);
        c=vec3(.43,.041,.026)*(.93+fibre);
        N=relief(N,v,fibre*.00017);
        shine=.34;
      #endif
      #ifdef PINNA
        float y=(crown-p.y)*1000.;
        if(y<119.||y>171.||abs(p.x)<.066||p.z<-.035)discard;
        c*=.62+.47*smoothstep(.067,.078,abs(p.x));
      #endif
      #ifdef FIBRES
        c=musclePaint(p,c,h);
        N=relief(N,v,h);
        occ=mix(1.,.13+.87*ao,ambient);
        #ifdef STRAP
          float fiber=ridge(188.*tex.y+2.*sin(tex.y*38.+tex.x*3.));
          c=mix(red*(.91+fiber),tendon,.11+.75*smoothstep(.24,.51,abs(tex.x-.5)));
          N=relief(normalize(n),v,.0003*fiber);
        #endif
      #endif
      #ifdef FACE
        c=facePaint(p,h);
        N=relief(N,v,h);
        occ=.38+.62*ao;
      #endif
      #ifdef IRIS
        vec2 q=local.xy*vec2(1.21,1.);
        float r=length(q);
        float a=atan(q.y,q.x);
        c=vec3(.91,.82,.69)*(.67+.33*line(q.x,.65));
        vec3 iris=vec3(.061,.20,.18)*(.88+.19*sin(68.*a)+.12*sin(38.*a+22.*r));
        iris=mix(iris,vec3(.012,.024,.024),smoothstep(.30,.43,r));
        c=mix(c,iris,band(r,.418,.45));
        c=mix(c,vec3(.004,.006,.009),band(r,.16,.2));
        c+=vec3(.97)*line(length(q-vec2(-.14,.15)),.068);
        float lid=abs(q.y+.031)-.353+.37*sq(q.x);
        c=mix(c,vec3(.57,.195,.128)*(.91-.71*line(lid-.054,.045)),smoothstep(-.026,.036,lid));
        shine=.56;
      #endif
      #ifdef CORTEX
        c=vec3(.86,.242,.156);
        c*=.94+.041*sin(745.*p.y+4.*sin(432.*p.z)+4.*cos(301.*p.x));
        float fine=sin(151.*p.z+3.*cos(137.*p.x)+2.*cos(220.*p.y))+.32*cos(385.*p.z+738.*p.x);
        c.gb*=1.-.17*line(fine,.093);
        shine=1.25;
        occ=.116+.884*pow(clamp(ao,0.,1.),1.31);
      #endif
      vec3 L=normalize(vec3(-.56,.81,.72));
      float diffuse=clamp(dot(N,L)*.69+.31,0.,1.);
      float side=max(0.,dot(N,normalize(vec3(1.,.29,.28))));
      float rim=pow(clamp(1.-abs(N.z),0.,1.),3.);
      float HV=clamp(dot(N,normalize(L+vec3(0.,0.,1.))),0.,1.);
      float spec=pow(HV,32.)*.19+pow(HV,91.)*.16;
      float accent=clamp(chosen,0.,1.);
      #ifdef FIBRES
        // Retain striation contrast and tendon values in the amber selection.
        float value=clamp(dot(c,vec3(.76,.20,.04)),.08,1.);
        c=mix(c,vec3(1.44,.57,.056)*value + .18*c,accent*.89);
        shine=.72;
      #else
        c=mix(c,vec3(1.,.384,.024),accent*.87);
      #endif
      vec3 lit=c*(vec3(.21,.128,.135)+diffuse*vec3(1.12,.96,.84)+side*vec3(.19,.22,.38));
      lit+=spec*shine*vec3(.95,.77,.66)+rim*vec3(.14,.217,.43)+pow(max(0.,N.y),7.)*.07;
      lit*=vec3(occ,occ*mix(.45,1.,occ),occ*mix(.6,1.,occ));
      #ifdef FIBRES
        lit+=accent*vec3(.18,.062,.007)*(.25+.75*occ)+accent*rim*vec3(.36,.16,.025);
      #else
        lit+=accent*vec3(.29,.058,.004)+joint*vec3(.04,.32,.42);
      #endif
      if(chosen<-.5)lit=vec3(.035,.95,.93)*(.24+.72*diffuse+.24*rim)*(.46+.54*occ)+.19*lit;
      gl_FragColor=vec4(lit,fade<.99?fade*(.42+rim*1.7):1.);
      #include <colorspace_fragment>
    }`,
  })
  return mat
}
const palettes = {
  skeleton: '#e8d2b8',
  skin: '#cda698',
  muscles: '#c43a2f',
  nerves: '#ffcd44',
  joints: '#41e3ff',
  organs: '#be5858',
  vessels: '#ef3d58',
}
const colors = {
  reproductive: '#6cdeff',
  heart: '#d63841',
  lung: '#ef8e98',
  liver: '#8d3544',
  kidney: '#ae3d47',
  stomach: '#f89476',
  colon: '#c76f4a',
  small_intestine: '#ed9b76',
  gallbladder: '#66ad7b',
  pancreas: '#f1bc76',
  spleen: '#9c456e',
  brain: '#edb3a5',
  trachea: '#88bcbe',
  bronchi: '#90beb2',
  bladder: '#edb483',
  eye: '#c1ddf4',
  teeth: '#fcf1d7',
  chest_muscles: '#d84135',
  abdominal_muscles: '#d84432',
  deltoid: '#c9392c',
  quadriceps: '#ca4843',
  neck_muscles: '#cc5946',
}

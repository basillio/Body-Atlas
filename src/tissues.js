// Procedural anatomical illustration. All inputs are in object/world coordinates,
// so striations, tendinous margins and landmarks follow the model during orbit.
export const common = `
  float sq(float x){return x*x;}
  float line(float d,float width){return exp(-sq(d/width));}
  float ridge(float t){
    float detail=1.-smoothstep(.8,4.,fwidth(t));
    return (.15*sin(t)+.068*sin(2.76*t+.32*sin(.26*t)))*detail+
      .085*sin(.37*t)*(1.-smoothstep(2.,10.,fwidth(t)));
  }
  float band(float d,float a,float b){return 1.-smoothstep(a,b,abs(d));}
  vec3 tendon=vec3(.94,.71,.54);
  vec3 red=vec3(.54,.046,.032);
  vec3 cord(vec3 prev,float d,float width,float phase,float t){
    float u=abs(d)/max(width,.01);
    vec3 m=red*(.54+.64*line(u,.65)+ridge(phase));
    m=mix(m,tendon,.64*smoothstep(.68,.97,u)+.24*t);
    prev*=1.-.65*line(u-1.,.16);
    return mix(prev,m,band(u,.89,1.05));
  }
  // Derivative-based relief, independent of mesh tessellation.
  vec3 relief(vec3 n,vec3 v,float h){
    vec3 a=dFdx(v),b=dFdy(v),s=cross(b,n),t=cross(n,a);
    float det=dot(a,s);
    return normalize(n-sign(det)*(dFdx(h)*s+dFdy(h)*t)/max(abs(det),1.e-12));
  }
`
export const muscleShader = `
  vec3 musclePaint(vec3 p,vec3 c,inout float h){
    float x=abs(p.x)*1000.,y=p.y*1000.,z=p.z*1000.;
    float f=(p.y-lower)/max(.001,upper-lower);
    float along=1.-abs(2.*f-1.);
    float endband=1.-smoothstep(.06,.38,along);
    float s=x+.38*z+4.*sin(y*.024+x*.014);
    float white=.06+endband*.39;
    float shadow=1.;
    
    if(group==1){ // pectoral fan
      float Y=(y-mix(1330.,1210.,female))*(1.+female*.13);
      s=160.*atan(Y-13.,max(12.,199.-x))+.17*z;
      white=.86*band(x,9.,23.)+.72*smoothstep(142.,184.,x);
      shadow*=1.-.48*line(x-6.,5.);
    }else if(group==2){ // rectus, tendinous intersections and oblique sheets
      float Y=(y-mix(865.,873.,female))*mix(1.,1.33,female);
      float w=31.+25.*smoothstep(40.,245.,Y);
      float center=1.-smoothstep(w-3.,w+3.,x);
      float vertical=x/w*44.;
      float side=(Y-.82*x+.003*x*x+.36*z);
      s=mix(side,vertical,center);
      float q=Y+.005*sq(x-26.)-.095*x;
      float belly=band(Y-238.,142.,174.)*center;
      float fold=min(abs(q-152.),min(abs(q-219.),min(abs(q-279.),abs(q-335.))));
      float lateral=line(x-w,3.8);
      float seam=max(line(x,4.),line(fold,3.2)*belly);
      float sculpt=sin(3.14159*clamp(x/w,0.,1.))*belly;
      float plump=sculpt*smoothstep(0.,27.,fold);
      float serration=pow(.5+.5*cos(.144*side),8.)*(1.-center)*smoothstep(133.,282.,Y);
      white=.055+.73*line(x,2.7)+.37*line(fold,1.9)*belly+.28*lateral+.43*band(Y,25.,82.)+.13*serration;
      shadow*=1.-.52*seam-.15*lateral-.33*serration;
      shadow*=.8+.27*plump;
      h+=.007*plump-.0023*seam-.0014*lateral-.0013*serration;
    }else if(group==3){ // thigh
      s=x+.18*z+.048*y+6.*sin(y*.015+z*.013);
      white=.09+.78*band(y-mix(438.,422.,female),46.,124.)+.35*endband;
    }else if(group==4){ // forearm and upper arm
      s=x+.44*z+(female>.5?.27:.21)*y+3.*sin(.027*y);
      white=.055+.81*endband+.23*band(y-mix(892.,812.,female),24.,83.);
    }else if(group==5){ // shin, calf
      s=x+.43*z+.032*y+4.*cos(y*.019);
      white=.08+.79*band(y,101.,245.)+.62*smoothstep(355.,477.,y);
    }else if(group==6){ // gluteal / shoulder blade
      s=y+.5*z-.48*x;
      white=.05+.62*endband;
    }else if(group==7){ // deltoid
      s=.36*x-.89*z+5.*sin(y*.018+x*.014);
      white=.045+.6*endband;
    }else if(group==8){
      s=z+.5*x;
      white=.42+.43*endband;
    }else if(group==9){
      s=y+(.6-f)*x*2.+.22*z;
      white=.07+.65*endband+.46*band(x,1.,12.);
    }else if(group==10){
      s=sqrt(x*x+.26*z*z)+.14*z-.29*y;
      white=.1+.55*endband;
    }
    float phase=s*2.53+.37*sin(s*.24+y*.042)+.23*cos(z*.13+s*.064);
    // Suppress aliasing on foreshortened surfaces and at low zoom.
    float fibre=.66*ridge(phase)+.034*sin(s*.35)*(1.-smoothstep(1.,8.,fwidth(s)));
    h+=fibre*.00016;
    c*=shadow*(1.+fibre);
    return mix(c,tendon*(.92+fibre)*shadow,clamp(white+fibre*.22,0.,.94));
  }
`
export const faceShader = `
  vec3 facePaint(vec3 p,inout float h){
    vec3 q=vec3(abs(p.x),crown-p.y,p.z)*1000.;
    float x=q.x, z=q.z;
    float y=q.y+female*(17.+2.*smoothstep(114.,175.,q.y));
    float front=smoothstep(4.,64.,z);
    float lat=smoothstep(30.,60.,x);
    float scalp=1.-smoothstep(20.,72.,y);
    float forehead=band(x,36.,60.)*front;
    float arch=140.-.007*sq(z-10.)+.07*z;
    float occipital=mix(-19.,-10.,female);
    float temporal=atan(z-occipital,152.-y)*108.;
    vec3 cream=vec3(.92,.67,.50);
    vec3 fascia=cream*(.81+.26*ridge(.7*temporal));
    vec3 c=mix(red,cream,.22+.44*scalp);
    c*=.85+ridge(temporal*2.6)*(.75-.4*scalp);
    c=mix(c,fascia,.75*scalp);
    // Radial temporal fibres behind the zygomatic arch
    float temple=band(length(vec2((z-occipital)/65.,(y-87.)/58.)),.86,1.06)*lat;
    c=mix(c,red*(1.+ridge(temporal*2.23)),temple);
    float r=x+.04*y+.0015*sq(y-81.);
    c=mix(c,(red+vec3(.08,.017,.013))*(1.+ridge(3.5*r)),forehead*band(y-80.,34.,56.));
    // Jaw angle, masseter and fascial rim
    float jawY=208.-.008*sq(54.-z)-.054*z;
    float mass=z+.23*(y-153.)-16.+.052*x;
    float jaw=lat*band(y-164.,26.,38.);
    c=mix(c,cord(c,mass,22.-.06*(y-152.),mass*3.,smoothstep(171.,199.,y)),jaw);
    h+=jaw*.003*line(mass,18.);
    float jawLine=lat*smoothstep(-28.,12.,z)*band(y-jawY,2.,6.);
    c=mix(c,cream,.68*jawLine);
    float cheekbone=lat*band(z-25.,26.,47.)*band(y-arch,2.8,6.);
    c=mix(c,cream,cheekbone*.86);
    h+=.003*cheekbone;
    // Oblique cheek bundles converge at the angle of the mouth.
    float lateral=x+.63*(75.-z);
    float cheek=band(lateral-51.,25.,34.)*smoothstep(10.,31.,z);
    float d=y-184.+.65*(lateral-22.);
    float thin=y-171.+.82*(lateral-24.);
    c=mix(c,cord(c,d,6.1,d*4.,.1),cheek);
    c=mix(c,cord(c,thin,4.6,thin*4.,.32),cheek);
    h+=cheek*(.0026*line(d,5.)+.0019*line(thin,4.));
    float strap=x-16.-(y-145.)*.22;
    c=mix(c,cord(c,strap,5.2,strap*3.6,.15),front*band(y-154.,9.,16.));
    // Concentric orbicularis oculi and eyelid crease
    float eyeY=y-122.+.079*(x-31.);
    float ring=length(vec2((x-31.)*.78,eyeY));
    float orbit=band(ring,20.,24.)*smoothstep(22.,54.,z);
    float orbRim=line(ring-20.6,1.4);
    float lid=length(vec2((x-31.)*.55,eyeY*1.12));
    vec3 around=red*(1.03+ridge(ring*4.2));
    around=mix(around,cream,.49*orbRim+.53*band(lid,6.,10.));
    around*=1.-.52*line(lid-7.,1.15)-.35*line(ring-17.,1.45);
    c=mix(c,around,orbit);
    h+=orbit*(.0024*line(ring-12.,4.5)+.001*orbRim-.00065*line(lid-7.,1.));
    // Nasal cartilage and nostril contours
    float nose=band(x,8.+.33*max(y-134.,0.),13.+.30*max(y-134.,0.))*band(y-141.,16.,23.)*smoothstep(67.,81.,z);
    c=mix(c,vec3(.71,.32,.209)*(.92+.2*line(x,6.)),nose);
    float nostril=line(x-10.,5.3)*line(y-158.6+.15*(x-9.),2.5)*smoothstep(75.,84.,z);
    c*=1.-nostril*.94;
    h-=.0015*nostril;
    // Lips, perioral muscle and chin
    float mouthY=y-184.+.055*x+.9*line(x-6.,4.);
    float lip=length(vec2(x*.36,mouthY));
    float oral=length(vec2(x*.58,mouthY));
    float mouth=band(oral,17.,21.)*front;
    c=mix(c,red*(.8+ridge(oral*3.4)),mouth);
    c=mix(c,vec3(.66,.205,.16)*(.69+.31*line(mouthY-4.,3.)),front*band(lip,6.,9.));
    float crease=front*band(x,20.,26.)*line(mouthY,1.32);
    c*=1.-.95*crease;
    h+=front*.0019*line(lip-4.5,2.)-.001*crease;
    float chin=band(x,12.,25.)*band(y-207.,7.,14.)*front;
    c=mix(c,red*(.99+ridge(3.2*x)),chin);
    if(female>.5)c=mix(c,vec3(.76,.315,.215),smoothstep(63.,69.,x)*band(z+10.,12.,18.)*band(y-143.,19.,30.));
    if(windowOpen>.5){
      float w=windowDistance(q);
      if(w<0.) discard;
      float edge=band(w,5.5,9.);
      c=mix(c,vec3(.88,.67,.5)*(.97-.49*line(w-2.,.8)-.21*line(w-6.,1.)),edge);
      h+=.0013*edge+.0006*line(w-4.,1.5);
    }
    // Clean jaw-to-neck transition, limited to the head shell.

    if(y>max(213.,237.+.22*z-.31*(x-30.)))discard;
    float lowerJaw=smoothstep(185.,208.,y)*smoothstep(0.,34.,48.-z);
    c=mix(c,red*(.7+ridge(z*2.3+y*.83)),lowerJaw);
    if(abs(zone)>.5){
      float mask=0.;
      if(zone==1.)mask=forehead*band(y-76.,26.,37.);
      if(zone==5.)mask=mouth;
      if(zone*p.x>0.){
        if(abs(zone)==2.)mask=orbit;
        if(abs(zone)==3.)mask=cheek*max(band(d,5.,6.6),band(thin,3.8,5.));
        if(abs(zone)==4.)mask=jaw*band(mass,16.,23.);
      }
      c=mix(c,vec3(1.,.46,.043),.78*mask);
    }
    return c;
  }
`

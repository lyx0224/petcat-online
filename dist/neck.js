import {clamp,lerp,spring} from './model.js';

const smooth=t=>(t=clamp(t),t*t*(3-2*t));

// Landmark travel per atlas frame in thousandths of body width/height.
// Far ear, near ear, eye and muzzle, measured before and after the turn.
const travel=[
  [[0,-9, 2,-10, 3,-2, 0,0], [0,-2, 9,-8, 7,-2, 4,4]],
  [[0,-8, 2,-9, 4,0, 2,2],   [0,-2, 8,-7, 7,-2, 4,2]],
  [[-2,-8, 4,-11, 4,-4, 0,-1],[0,-3, 7,-7, 3,-2, 2,3]]
];

// The pose atlas supplies the face and pinnae. The upper spine and shoulder
// girdle have different response times and stay loaded briefly on the way down.
export class Neck {
  constructor(){this.reset();}
  reset(){
    this.extension=this.speed=this.load=this.velocity=this.turn=this.angular=0;
  }
  step(dt,lift,gaze,reduced){
    if(reduced){this.reset();return;}
    const reach=smooth(Math.sqrt(lift/.86));
    const twist=smooth((lift-.34)/.66);
    [this.extension,this.speed]=spring(this.extension,this.speed,reach,dt,370,34);
    [this.load,this.velocity]=spring(this.load,this.velocity,this.extension,dt,148,22);
    [this.turn,this.angular]=spring(this.turn,this.angular,twist*(1+.25*(gaze.dx??0)),dt,235,27);
    if(!lift&&Math.abs(this.load)+Math.abs(this.extension)+Math.abs(this.turn)<.001)this.reset();
  }
  apply(field,gaze,aspect,shape,pose){
    const {x:shiftX,y:shiftY,roll}=gaze;
    const fraction=(pose-Math.round(pose))*.001;
    const {extension,load,turn}=this;
    const raised=extension+load+Math.abs(turn);
    if(raised+Math.abs(shiftX)+Math.abs(shiftY)+Math.abs(roll)+10*Math.abs(fraction)<.0001)return;
    field.headActive=true;
    const {cols,rows,mesh}=field;
    const [fx,fy,nx,ny,ex,ey,mx,my]=travel[shape][pose<10?0:1];
    const c=Math.cos(roll)-1,s=Math.sin(roll);
    // A short cervical link pitches up around the withers. Project the
    // shortening along the spine and the rise toward the overhead camera.
    const pitch=.46*extension,reach=.22*(1-Math.cos(pitch)),rise=.22*Math.sin(pitch);
    const forward=.012*load+.008*(extension-load);
    const shoulderLift=load*(shape===1?.026:.032);
    const shift=shape===2?.89:1;
    for(let x=0;x<cols*.695;x++){
      const u=x/cols,dx=u-.24,side=smooth((u-.07)/.19);
      const earX=lerp(fx,nx,side),earY=lerp(fy,ny,side);
      const weight=smooth((.59-u)/.32),atlas=smooth((.465-u)/.14);
      const scapula=smooth((u-.22)/.20)*smooth((.695-u)/.285);
      const spine=smooth((.57-u)/.31);
      const skull=smooth((.43-u)/.27);
      const fore=smooth((.695-u)/.33);
      const lateral=smooth(u/.062);
      for(let y=0;y<=rows;y++){
        const v=y/rows,dy=(v-.51)*aspect,i=(y*(cols+1)+x)*5;
        // Correct only the distance to the adjacent frame, leaving the
        // continuous weight transfer independent of frame quantization.
        const face=smooth((v-.27-side*.27)/.22),nose=smooth((v-.74)/.13)*(1-side);
        const stepX=lerp(lerp(earX,ex,face),mx,nose);
        const stepY=lerp(lerp(earY,ey,face),my,nose);
        const near=smooth((v-.23)/.56);
        const mantle=scapula*(.73+.27*near);
        const center=v-.51;
        // The lower shoulder rolls under the cheek while the opposite
        // shoulder bears the load. Keep the trailing ribs and pelvis fixed.
        const tx=spine*reach-fore*forward+turn*mantle*(.014+.039*center)
          +rise*spine*(u-.19)*.27+.012*turn*skull*near;
        const ty=-rise*spine*(.30+.23*skull*near)+mantle*(-shoulderLift+.022*turn*near)
          +turn*spine*(.018*near-.010)+load*scapula*center*.016;
        mesh[i]+=lateral*(weight*(shiftX+dx*c-dy*s)+shift*tx+fraction*stepX*atlas);
        const vertical=weight*(shiftY+(dx*s+dy*c)/aspect)+shift*ty+fraction*stepY*atlas;
        // Distribute travel to the image border without concentrating the
        // compression in a single row above the raised shoulder.
        const surfaceV=v+mesh[i+1];
        const margin=Math.max(0,Math.min(surfaceV,1-surfaceV));
        const edge=margin/(margin+.025+Math.abs(vertical)*1.55);
        mesh[i+1]+=vertical*edge;
        // Broad light across the moving shoulder, with occlusion beneath
        // the jaw. The narrow fold follows the cheek as the face turns.
        const ridge=smooth(1-Math.abs(v-.32)/.37);
        const under=smooth(1-Math.abs(v-.69)/.34);
        const seam=.352+.067*turn-.23*(v-.48)**2;
        const shade=smooth(1-Math.abs(u-seam)/.105);
        mesh[i+2]+=scapula*load*(.076*ridge-.039*near)
          -shade*(.098*extension+.050*turn)*under;
      }
    }
  }
}

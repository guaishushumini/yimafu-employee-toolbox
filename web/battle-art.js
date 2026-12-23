// Vector artwork is local, including the city, instrument ticks and rank medals.
export function wings(){
 return `<svg class="wings" viewBox="0 0 1600 95" preserveAspectRatio="none" aria-hidden="true">
 <defs><linearGradient id="rail"><stop stop-color="#277fff" stop-opacity=".05"/><stop offset=".8" stop-color="#3993ff"/><stop offset="1" stop-color="#79eaff"/></linearGradient>
 <linearGradient id="wing" x2="0" y2="1"><stop stop-color="#1064be" stop-opacity=".65"/><stop offset="1" stop-color="#082247" stop-opacity=".03"/></linearGradient>
 <linearGradient id="strut"><stop stop-color="#1954ba"/><stop offset="1" stop-color="#63eeff"/></linearGradient>
 <g id="half">
 <path d="M0 10H442L515 78H707L728 84H800V0H0Z" fill="url(#wing)"/>
 <path d="M0 9H442L515 77H706L728 84H800M0 16H441L511 83H652" stroke="url(#rail)" stroke-width="1.2" fill="none"/>
 <path d="M0 0H474L534 66H512L449 6H0Z" fill="url(#rail)" opacity=".44"/>
 <path d="M450 5H470L489 25H472ZM478 29H493L507 44H493ZM498 48H512L524 62H513Z" fill="url(#strut)"/>
 <path d="M0 71h430l47-42M342 71h79l17-16" fill="none" stroke="#3186e1" opacity=".35"/>
 <path d="M479 68h12l-22-20h-12ZM459 68h10l-18-15h-10ZM440 68h9l-10-9h-9Z" fill="#237fff" opacity=".6"/>
 <path d="M518 76H705L720 80" stroke="url(#rail)" stroke-width="3" fill="none"/>
 </g></defs><use href="#half"/><use href="#half" transform="translate(1600 0) scale(-1 1)"/></svg>`
}
export function skyline(){
 let buildings='',stars='',grid='',seed=192
 const random=()=>{seed=(seed*48271)%2147483647;return seed/2147483647}
 for(let i=0;i<95;i++)stars+=`<circle cx="${random()*800}" cy="${random()*245}" r="${random()*1.4}" fill="#8ceafa" opacity="${random()*.7}"/>`
 for(let i=0;i<2;i++){
   for(let x=-5;x<810;){
     const w=9+Math.floor(random()*24)
     const h=Math.round((35+random()*182)*Math.pow(Math.abs(400-x)/400,1.1))*(i?.73:1)+7
     const y=280-h
     buildings+=`<g opacity="${i?.82:.52}"><path d="M${x} 280V${y}l${w*.65} -6L${x+w} ${y}V280" fill="url(#facade)" stroke="#308cec" stroke-width=".7"/>
     <path d="M${x+w*.65} ${y-6}V280H${x+w}V${y}" fill="#061e47"/>
     <path d="M${x+2} ${y+7}h${w*.58}V278H${x+2}Z" fill="url(#lights)" opacity="${random()*.8}"/>
     ${h>80?`<path d="M${x+w*.5} ${y-4}v-18" stroke="#448bdf"/><circle cx="${x+w*.5}" cy="${y-22}" r="1.7" fill="#57e8ff"/>`:''}</g>`
     x+=w+random()*5
   }
 }
 for(let i=-15;i<=15;i++)grid+=`<path d="M400 234L${400+i*55} 380"/>`
 return `<svg class="skyline" viewBox="0 0 800 380" preserveAspectRatio="none" aria-hidden="true"><defs>
 <linearGradient id="facade" x2="0" y2="1"><stop stop-color="#2475c1"/><stop offset="1" stop-color="#04142d"/></linearGradient>
 <linearGradient id="fade" x2="0" y2="1"><stop stop-color="#081f43" stop-opacity=".3"/><stop offset=".7" stop-color="#0672db" stop-opacity=".05"/><stop offset="1" stop-color="#030e24"/></linearGradient>
 <pattern id="lights" width="5" height="8" patternUnits="userSpaceOnUse"><rect width="2" height="3" fill="#4fabff"/></pattern>
 <radialGradient id="shine"><stop stop-color="#1398ff" stop-opacity=".7"/><stop offset="1" stop-color="#148dee" stop-opacity="0"/></radialGradient></defs>
 ${stars}${buildings}
 <ellipse cx="400" cy="278" rx="500" ry="48" fill="url(#shine)"/>
 <g fill="none" stroke="#328dff" opacity=".4" stroke-width=".9">${grid}<path d="M0 287H800M0 303H800M0 325H800M0 355H800"/></g>
 <path d="M0 0H800V380H0Z" fill="url(#fade)"/>
 <g stroke="#2b91ff" fill="none"><ellipse cx="400" cy="300" rx="338" ry="59" opacity=".3"/><ellipse cx="400" cy="300" rx="300" ry="47" stroke-dasharray="3 5" opacity=".72"/><ellipse cx="400" cy="300" rx="260" ry="38" stroke-width="2"/><ellipse cx="400" cy="299" rx="234" ry="33" stroke="#3bcdfc" stroke-dasharray="160 38 55 42" stroke-width="3"/></g>
 <ellipse cx="400" cy="300" rx="240" ry="42" fill="url(#shine)"/>
 </svg>`
}
const position=(a,r)=>[200+Math.sin(a*Math.PI/180)*r,193-Math.cos(a*Math.PI/180)*r].map(x=>x.toFixed(2)).join(' ')
const arc=(r,a=-126,b=126)=>'M'+position(a,r)+'A'+r+' '+r+' 0 '+(b-a>180?1:0)+' 1 '+position(b,r)
export function instrument(percent){
 const p=Math.min(percent,100)
 let ticks=''
 for(let i=0;i<=100;i++){
   const a=-126+i*2.52
   ticks+=`<path d="M${position(a,171)}L${position(a,i%10===0?186:178)}" stroke="${i<=p?'#77eaff':'#3474bc'}" stroke-width="${i%10===0?2.6:1.5}"/>`
 }
 const v=position(-126+2.52*p,149).split(' ')
 return `<svg class="dial" viewBox="0 0 400 335" aria-hidden="true"><defs>
 <radialGradient id="core"><stop stop-color="#0a3a72"/><stop offset=".78" stop-color="#092048" stop-opacity=".94"/><stop offset="1" stop-color="#0c3d79" stop-opacity=".52"/></radialGradient>
 <linearGradient id="sweep" x1="0" y1=".4" x2="1" y2=".1"><stop stop-color="#1463fb"/><stop offset=".48" stop-color="#22bdff"/><stop offset="1" stop-color="#51ffdf"/></linearGradient>
 <filter id="bleed" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="5"/></filter></defs>
 <circle cx="200" cy="193" r="130" fill="url(#core)"/>
 <g fill="none">${ticks}
 <path d="${arc(164)}" stroke="#38a2ff" stroke-width="1.2"/>
 <path d="${arc(149)}" stroke="#123764" stroke-width="18"/>
 <path d="${arc(149)}" pathLength="100" stroke="url(#sweep)" stroke-dasharray="${p} 100" stroke-width="21" opacity=".8" filter="url(#bleed)"/>
 <path d="${arc(149)}" pathLength="100" stroke="url(#sweep)" stroke-dasharray="${p} 100" stroke-width="16"/>
 <path d="${arc(149)}" pathLength="100" stroke="#00224e" stroke-width="17" stroke-dasharray=".14 1.86"/>
 <path d="${arc(131)}" stroke="#2d8ee2" stroke-width="1.4"/>
 <path d="${arc(124,-92,-46)}${arc(124,46,92)}" stroke="#55ccff" stroke-width="2"/>
 <path d="${arc(117,-110,110)}" stroke="#2c7add" stroke-dasharray="1 6" stroke-width="2"/></g>
 <circle cx="${v[0]}" cy="${v[1]}" r="12" fill="#8afaff" filter="url(#bleed)"/>
 <circle cx="${v[0]}" cy="${v[1]}" r="6" fill="#fff" stroke="#55fcec" stroke-width="2"/>
 <path d="M128 277H272M160 287H240" stroke="#36c7fe" opacity=".7"/><path d="M194 277l6 6 6-6-6-6Z" fill="#86faff"/>
 </svg>`
}
export function medal(j){
 const [light,mid,shadow]=[['#fff5b6','#ffbd42','#a8550f'],['#ffffff','#bcd9f6','#5575a5'],['#ffe2be','#f49457','#8a3720']][j]
 return `<svg class="medal" viewBox="0 0 108 84" aria-hidden="true"><defs>
 <linearGradient id="metal${j}" x1=".35" x2=".7" y2="1"><stop stop-color="${mid}"/><stop offset=".32" stop-color="${light}"/><stop offset=".65" stop-color="${mid}"/><stop offset="1" stop-color="${shadow}"/></linearGradient>
 <path id="feather${j}" d="M36 33 1 22l8 15 27 8ZM32 46 10 40l8 10 17 4ZM32 56 20 53l9 9h10Z"/></defs>
 <g fill="url(#metal${j})"><use href="#feather${j}"/><use href="#feather${j}" transform="translate(108 0) scale(-1 1)"/>
 <path d="M20 30 54 16 88 30 82 60 54 81 26 60Z" stroke="${light}" stroke-width="1"/>
 <path d="M28 34 54 23 80 34 75 57 54 72 33 57Z" fill="${shadow}" stroke="${light}"/>
 <path d="M54 23 80 34 75 57 54 72Z" opacity=".28"/>
 <path d="M40 22 35 7l12 6L54 1l7 12 12-6-5 15Z" stroke="${light}"/>
 <text x="53" y="60" font-family="Arial" font-size="38" font-weight="900" font-style="italic" text-anchor="middle" fill="${light}">${j+1}</text></g></svg>`
}

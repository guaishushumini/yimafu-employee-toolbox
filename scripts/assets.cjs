// Optional asset refresh. The generated assets are checked in.
const fs=require('node:fs'),lucide=require('lucide'),sharp=require('sharp')
const names=`Activity Archive ArrowDownToLine ArrowLeft ArrowRight ArrowUpRight BadgeCheck Bell BellDot BookOpen Boxes Box BriefcaseBusiness CalendarCheck CalendarDays Check CheckCheck ChevronDown ChevronLeft ChevronRight ChevronUp ChevronsUpDown CircleAlert CircleCheck CircleCheckBig CircleHelp CirclePlus ClipboardCheck ClipboardList Clock Clock3 CloudUpload CodeXml Copy Database DatabaseBackup Download Ellipsis EllipsisVertical Eye EyeOff File FileCheck FileCheck2 FileClock FileHeart FileInput FileLock2 FilePlus2 Files FileSearch FileText FileUp Filter FlaskConical Folder FolderClosed FolderOpen FolderPlus FolderSearch Globe GraduationCap Hand HeartHandshake History House IdCard Info Landmark Laptop Layers Layers3 LayoutDashboard LayoutGrid LibraryBig Link Lock LockKeyhole LogOut Megaphone Menu MessageCircle MessageSquare MoreHorizontal MousePointerClick NotebookPen Package PackagePlus PanelLeft Paperclip Pencil PencilLine Plus Printer RefreshCw RefreshCcw RotateCcw Rocket Save ScanFace ScanLine ScanSearch Scale Search Send Settings Settings2 Shield ShieldAlert ShieldCheck ShieldEllipsis SlidersHorizontal Smartphone Sparkles SquareCheck SquarePen Star Tags Trash2 TriangleAlert Unlock Upload User UserCheck UserRound UserRoundCheck UserRoundPlus UserSearch Users UsersRound WalletCards X XCircle Zap`.split(' ')
const icon=n=>lucide[n].map(([tag,obj])=>`<${tag} ${Object.entries(obj).map(([k,v])=>k+'="'+v+'"').join(' ')}/>`).join('')
fs.writeFileSync('web/assets/icons.svg','<svg xmlns="http://www.w3.org/2000/svg">'+names.map(n=>`<symbol id="${n}" viewBox="0 0 24 24">${icon(n)}</symbol>`).join('')+'</svg>')
async function build(){
  for(const n of 'shield brand avatar'.split(' ')){
    await sharp('web/assets/'+n+'.svg',{density:260}).resize(n==='shield'?780:160).png().toFile('miniprogram/assets/'+n+'.png')
  }
  for(const n of 'House LayoutGrid UserRound Boxes ShieldCheck Clock3 ClipboardCheck ScanSearch ArrowRight ChevronRight ChevronLeft CircleHelp FileText FileCheck2 MessageSquare Globe IdCard LockKeyhole Check Plus CodeXml BookOpen UserRoundCheck Bell'.split(' ')){
    for (const shade of ['#2863ef','#8190a7']){
      const source=`<svg width="72" height="72" viewBox="0 0 24 24" fill="none" stroke="${shade}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">${icon(n)}</svg>`
      await sharp(Buffer.from(source)).png().toFile('miniprogram/assets/'+n+(shade==='#8190a7'?'-off':'')+'.png')
      if(!['House','LayoutGrid','UserRound'].includes(n))break
    }
  }
}
build()

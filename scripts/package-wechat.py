#!/usr/bin/env python3
"""Assemble only the native client and review materials. No upload or credential handling."""
import argparse, json, os, re, subprocess, tempfile, shutil, zipfile
from pathlib import Path

root = Path(__file__).resolve().parent.parent
src = root / 'miniprogram'
parser = argparse.ArgumentParser()
parser.add_argument('--appid', help='微信小程序 AppID。默认读取 project.config.json')
args = parser.parse_args()
config = json.loads((root/'project.config.json').read_text())
appid = config.get('appid','') if args.appid is None else args.appid
if not re.fullmatch(r'wx[0-9a-fA-F]{16}', appid):
    parser.error('请填写本项目微信小程序的 AppID')
app = json.loads((src/'app.json').read_text())
brand = config['projectname']
home = json.loads((src/'pages/home/index.json').read_text())
if not re.fullmatch(r'[\w-]+',brand) or any(title != brand for title in [
        config['description'],app['window']['navigationBarTitleText'],home['navigationBarTitleText']]):
    parser.error('请核对工程名称、窗口标题与首页标题')
pages = app['pages'] + [p['root']+'/'+n for p in app['subPackages'] for n in p['pages']]
files = ['app.json', 'app.js', 'app.wxss', 'api.js', 'subscribe.js', 'apps.js', 'sitemap.json', 'xiaowukong-content.js', 'training-catalog.js']
for page in pages:
    if not re.fullmatch('[a-zA-Z0-9_/-]+', page):
        raise ValueError('页面路径无效')
    files.extend(page+suffix for suffix in ['.js','.json','.wxml','.wxss'])
config['appid'] = appid
config['setting']['urlCheck'] = True
version = '2.1.41'
if f'{brand} · {version}' not in (src/'pages/me/index.wxml').read_text():
    parser.error('请核对我的页面名称和版本号')
name = f'{brand}-微信提审包-{version}-{appid}'
out = root/'交付'/'微信小程序'
out.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(dir=out) as temp:
    stage = Path(temp)/name
    project = stage/'微信工程'
    dest = project/'miniprogram'
    dest.mkdir(parents=True)
    (project/'project.config.json').write_text(json.dumps(config, ensure_ascii=False, indent=2)+'\n')
    (dest/'env.js').write_text("module.exports={local:false,isIDE:false,base:'https://yg.payymf.com'}\n")
    content = ''
    for relative in files:
        source = src/relative
        if source.resolve()!=source:
            raise ValueError('仅允许工程内文件')
        code = source.read_text()
        code = re.sub(r'(?ms)^[ \t]*(?:// IDE-BEGIN|<!-- IDE-BEGIN -->).*?^[ \t]*(?:// IDE-END|<!-- IDE-END -->)\s*?\n', '', code)
        if re.search(r'IDE-(BEGIN|END)|127\.0\.0\.1|localhost|switchEnv|changeUser|https?://wx\.payymf\.com|BEGIN \w+ PRIVATE KEY|https?://[^/]+@', code):
            raise ValueError('不应交付的配置或代码 '+relative)
        target = dest/relative
        target.parent.mkdir(parents=True,exist_ok=True)
        target.write_text(code)
        content += code+'\n'
    assets=set(re.findall(r'assets/([\w-]+\.png)',content))
    assets |= {s+'.png' for s in re.findall(r"icon:'([a-zA-Z]+)'",(src/'apps.js').read_text())}
    assets |= {'Boxes.png','BookOpen.png'}
    (dest/'assets').mkdir()
    for asset in assets:
        file = src/'assets'/asset
        if file.resolve()!=file:
            raise ValueError('无效资源路径')
        shutil.copyfile(file,dest/'assets'/asset)
    guide = '微信注册与提审指南.html'
    text = (root/'docs'/guide).read_text().replace('../miniprogram/','微信工程/miniprogram/')
    if f'<h1>{brand}</h1>' not in text or text.count('<!-- PROJECT_APPID -->')!=1:
        parser.error('请核对提审指南中的工程名和 AppID 标记')
    (stage/guide).write_text(text.replace('<!-- PROJECT_APPID -->', f'工程 AppID　<code>{appid}</code><br>'))
    shutil.copyfile(src/'assets'/'brand.png',stage/(brand+'图标参考.png'))
    (stage/'请先阅读.txt').write_text(f'{brand} · 微信小程序 {version}\n\n'
        f'工程 AppID　{appid}\n上传前请核对微信后台的名称、AppID 和主体。\n'
        '请在微信后台的版本管理中核对开发、体验、审核和发布状态。\n打开「微信注册与提审指南.html」查看注册、审核说明和真机清单。\n'
        '用微信开发者工具导入「微信工程」文件夹。正式请求域名为 https://yg.payymf.com 。\n'
        '本包直接连接正式业务，不含测试账号或生产凭证。请使用隔离测试资料，勿提交真实业务操作。\n')
    subprocess.run(['bash',str(root/'scripts/check-wx.sh'),str(dest)],check=True,cwd=root)
    subprocess.run(['node','--test','tests/mini-release.test.cjs'],env={**os.environ,'WX_PACKAGE':str(dest)},check=True,cwd=root)
    archive = Path(temp)/(name+'.zip')
    with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED) as z:
        for f in sorted(stage.rglob('*')):
            if f.is_file():
                z.write(f,f.relative_to(temp))
    with zipfile.ZipFile(archive) as z:
        if z.testzip():
            raise ValueError('压缩文件有损坏')
    # Preserve an existing extracted copy in case the operator has configured it.
    folder,number = out/name,1
    while folder.exists() or Path(str(folder)+'.zip').exists():
        number+=1
        folder=out/(name+'-'+str(number))
    stage.rename(folder)
    target=Path(str(folder)+'.zip')
    archive.rename(target)
    print('页面',len(pages),'分包',len(app['subPackages']),'压缩包字节',target.stat().st_size)
    print(target)

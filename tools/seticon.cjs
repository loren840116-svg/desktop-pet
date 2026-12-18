// Sets the Windows .exe icon and file description without Wine. Usage: node seticon.cjs <exe> <ico>
process.chdir(require('path').join(__dirname, '..', 'app'));
require(require('path').join(__dirname, '..', 'app', 'node_modules', 'resedit', 'cjs.cjs')).load().then(ResEdit => {
const fs = require('fs');
const exe = process.argv[2], ico = process.argv[3];
const data = fs.readFileSync(exe);
const e = ResEdit.NtExecutable.from(data, { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(e);
const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(ico));
const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
const gid = groups.length ? groups[0].id : 1, lang = groups.length ? groups[0].lang : 1033;
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, gid, lang, iconFile.icons.map(i => i.data));
const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
if (vi) { vi.setStringValues({ lang: 1033, codepage: 1200 }, { ProductName: 'DesktopPet', FileDescription: '桌面寵物' }); vi.outputToResourceEntries(res.entries); }
res.outputResource(e);
fs.writeFileSync(exe, Buffer.from(e.generate()));
console.log('icon set', exe);
});

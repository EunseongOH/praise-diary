// Capacitor 8.7.1 SPM template: add one source file to the generated QA Xcode target,
// register a custom bridge controller in SceneDelegate. No production files are touched.
import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('..',import.meta.url));
const dir=path.join(root,'ios/App/App');
const scene=path.join(dir,'SceneDelegate.swift'),project=path.join(root,'ios/App/App.xcodeproj/project.pbxproj');
const source=path.join(root,'native/ios/GuestStorage.swift'),dest=path.join(dir,'GuestStorage.swift');
const original=await readFile(scene,'utf8'),pbx=await readFile(project,'utf8');
const old='window?.rootViewController = CAPBridgeViewController()',next='window?.rootViewController = QAGuestBridgeViewController()';
const exactly=(s,v)=>s.split(v).length===2;
if(!exactly(original,old)&&!exactly(original,next))throw Error('Unexpected iOS SceneDelegate; review manually');
if(original.includes(old)&&original.includes(next))throw Error('Ambiguous scene controller');
const sceneResult=original.includes(old)?original.replace(old,next):original;
const build='DACE00010000000000000001',ref='DACE00010000000000000002';
const changes=[
  ['/* Begin PBXBuildFile section */','/* Begin PBXBuildFile section */\n\t\t'+build+' /* GuestStorage.swift in Sources */ = {isa = PBXBuildFile; fileRef = '+ref+' /* GuestStorage.swift */; };'],
  ['/* Begin PBXFileReference section */','/* Begin PBXFileReference section */\n\t\t'+ref+' /* GuestStorage.swift */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = GuestStorage.swift; sourceTree = "<group>"; };'],
  ['9582B6822FE993A50072D4E8 /* SceneDelegate.swift */,','9582B6822FE993A50072D4E8 /* SceneDelegate.swift */,\n\t\t\t\t'+ref+' /* GuestStorage.swift */,'],
  ['9582B6832FE993A70072D4E8 /* SceneDelegate.swift in Sources */,','9582B6832FE993A70072D4E8 /* SceneDelegate.swift in Sources */,\n\t\t\t\t'+build+' /* GuestStorage.swift in Sources */,']
];
let result=pbx;
const installed=changes.map(([,replacement])=>exactly(pbx,replacement));
if(installed.some(Boolean)&&!installed.every(Boolean))throw Error('Partial iOS registration; review manually');
if(!installed.every(Boolean)){
  if(pbx.includes(build)||pbx.includes(ref)||pbx.includes('GuestStorage.swift'))throw Error('Xcode identifier collision');
  for(const [anchor,replacement] of changes){
    if(!exactly(result,anchor))throw Error('Unsupported generated PBX template: '+anchor);
    result=result.replace(anchor,replacement);
  }
}
// All checks precede writes. The generated project is disposable and re-running is idempotent.
await copyFile(source,dest);
if(sceneResult!==original)await writeFile(scene,sceneResult);
if(result!==pbx)await writeFile(project,result);
console.log('Registered isolated iOS GuestVault/GuestJournal in generated QA Xcode project');

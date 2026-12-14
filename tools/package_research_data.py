"""Bind the Windows release to its pinned rights-cleared research archive."""
import argparse,datetime,hashlib,json,pathlib
ROOT=pathlib.Path(__file__).resolve().parents[1]
def sha(path):
    with path.open('rb') as source:return hashlib.file_digest(source,'sha256').hexdigest()
def main():
    parser=argparse.ArgumentParser();parser.add_argument('--installer',type=pathlib.Path);parser.add_argument('--output-directory',type=pathlib.Path);args=parser.parse_args()
    version=json.loads((ROOT/'package.json').read_text(encoding='utf-8-sig'))['version']
    folder=(args.output_directory or ROOT/'dist'/version).resolve();installer=(args.installer or folder/f'Free-Bible-Reader-{version}-windows-x64-setup.exe').resolve()
    if not folder.is_relative_to((ROOT/'dist').resolve()):raise ValueError('Release outputs must remain in this project dist directory')
    if not installer.is_file():raise FileNotFoundError('Build and verify the new installer before preparing release metadata')
    manifest_path=folder/f'release-manifest-{version}.json';checksums=folder/f'SHA256SUMS-{version}.txt'
    if manifest_path.exists() or checksums.exists():raise FileExistsError('Create-only release metadata already exists')
    data=json.loads((ROOT/'data/research-release.json').read_text(encoding='utf-8-sig'))
    observed=[dict(item,observed_sha256=sha(ROOT/'data'/item['name'])) for item in data['assets']]
    if any(item['observed_sha256'].lower()!=item['sha256'].lower() for item in observed):raise ValueError('Research database differs from its pinned distribution input')
    old_archive=ROOT/'dist'/data['archive']
    if not old_archive.is_file() or old_archive.stat().st_size != data['bytes'] or sha(old_archive) != data['sha256']:
        raise ValueError('Local research archive must match the pinned rights-cleared release')
    installer_hash=sha(installer)
    speech=json.loads((ROOT/'licenses/TTS-SOURCES.json').read_text(encoding='utf-8-sig'))['release_source_bundle']
    speech_file=folder/speech['name']
    if not speech_file.is_file() or speech_file.stat().st_size!=speech['bytes'] or sha(speech_file)!=speech['sha256']:
        raise ValueError('Verified speech corresponding-source release asset is required')
    result={'application_version':version,'created_utc':datetime.datetime.now(datetime.UTC).isoformat(),'installer':{'name':installer.name,'bytes':installer.stat().st_size,'sha256':installer_hash},'speech_corresponding_source':{'name':speech_file.name,'bytes':speech['bytes'],'sha256':speech['sha256']},'research_data':data,'research_archive_verified':True,'verified_local_research_files':observed,'data_manifest_modified':False,'publication_performed':False}
    folder.mkdir(parents=True,exist_ok=True)
    with manifest_path.open('x',encoding='utf-8') as target:json.dump(result,target,indent=2)
    with checksums.open('x',encoding='ascii') as target:target.write(f'{installer_hash}  {installer.name}\n{speech["sha256"]}  {speech_file.name}\n')
    print(json.dumps({'status':'PASS','manifest':str(manifest_path),'checksums':str(checksums),'research_archive':data['url'],'research_sha256':data['sha256']},indent=2))
if __name__=='__main__':main()

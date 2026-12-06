#!/usr/bin/env python3
"""Offline structural validator; never writes into an application or approves art."""
import argparse, hashlib, io, json, pathlib, re, stat, zipfile
from jsonschema import Draft202012Validator, FormatChecker
from PIL import Image
ROOT = pathlib.Path(__file__).resolve().parents[1]

def check(ok, message):
    if not ok: raise ValueError(message)

def sha(data): return hashlib.sha256(data).hexdigest()
def canon(x): return json.dumps(x, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('utf-8')
def no_duplicate(pairs):
    out = {}
    for k,v in pairs:
        check(k not in out, f'Duplicate JSON key: {k}')
        out[k]=v
    return out

def decode(data): return json.loads(data.decode('utf-8'), object_pairs_hook=no_duplicate, parse_constant=lambda x: (_ for _ in ()).throw(ValueError(x)))

def safe_zip(path):
    out={}; total=0
    with zipfile.ZipFile(path) as z:
        entries=z.infolist(); check(len(entries)<=350,'Too many files')
        for entry in entries:
            name=entry.filename
            check(not entry.is_dir() and len(name)<=180 and re.fullmatch(r'[A-Za-z0-9_/-]+\.(png|webp|json|md)', name) and all(p not in ('','.', '..') for p in name.split('/')),f'Unsafe path: {name}')
            check(not stat.S_ISLNK(entry.external_attr>>16) and not entry.flag_bits&1, f'Symlink or encrypted file: {name}')
            check(name not in out and name.casefold() not in {x.casefold() for x in out}, f'Duplicate path: {name}')
            check(0<entry.file_size<=20_000_000, f'Invalid file size: {name}')
            total+=entry.file_size; check(total<=260_000_000,'Uncompressed archive too large')
            out[name]=z.read(entry)
    return out

def schema(data,kind):
    s=decode((ROOT/'schemas'/f'cover-{kind}.schema.json').read_bytes())
    Draft202012Validator(s,format_checker=FormatChecker()).validate(data)

def filecheck(files, descriptor, used):
    p=descriptor['path']; check(p in files and p not in used,f'Missing or reused file: {p}')
    data=files[p]; check(len(data)==descriptor['bytes'] and sha(data)==descriptor['sha256'],f'Hash or byte count mismatch: {p}'); used.add(p); return data

def imagecheck(data, fmt, size, mode=None):
    with Image.open(io.BytesIO(data)) as im:
        check(im.format==fmt and im.size==size and getattr(im,'n_frames',1)==1,f'Invalid image format, size or frame count: {im.format}, {im.size}')
        if mode: check(im.mode==mode,f'Invalid image mode: {im.mode}')
        im.verify()
    with Image.open(io.BytesIO(data)) as im: im.load()

def validate_startup(files):
    used={'startup.json'}; raw=files['startup.json']; d=decode(raw); schema(d,'startup')
    check(d['styleSpec']['path']=='style-spec.json' and d['instructions']['path']=='instructions.md','Invalid startup support paths')
    spec=filecheck(files,d['styleSpec'],used); check(sha(spec)==sha((ROOT/'style-spec.json').read_bytes()),'Unknown or altered style spec'); style=decode(spec)
    filecheck(files,d['instructions'],used).decode('utf-8')
    for ref in d['references']:
        check(ref['path'].startswith('references/') and ref['path'].endswith(('.png','.webp')),'Invalid reference path'); filecheck(files,ref,used)
    slots=set(); ids=set()
    for row in d['books']:
        s=row['slotId']; bid=row['book']['id']; check(s not in slots and bid not in ids,'Duplicate book or slot'); slots.add(s); ids.add(bid)
        check(row['coverInputSha']==sha(canon({'book':row['book'],'display':row['display']})),f'Input hash mismatch: {s}')
        check(row['display']['title']==row['book']['title'],f'Title mismatch: {s}')
        check(row['preferredPalette'] in style['palettes'],f'Unknown palette: {s}')
        if row['existingArtwork'] is not None:
            check(row['expectedActiveRevision'] is not None and row['existingArtwork']['path']==f'existing-covers/{s}.png','Existing artwork inconsistent'); imagecheck(filecheck(files,row['existingArtwork'],used),'PNG',(1024,1536),'RGB')
        if row['expectedActiveRevision'] is not None: check(row['existingArtwork'] is not None,'Missing active artwork')
    check(set(files)==used,'Unlisted Startup files')
    return d,style,sha(raw)

def validate_result(files,start,style,start_hash):
    used={'result.json'}; d=decode(files['result.json']); schema(d,'result')
    for k in ['exportId','baseSha','styleVersion','origin']: check(d[k]==start[k],f'Identity mismatch: {k}')
    check(d['startupSha']==start_hash,'Startup byte hash mismatch')
    check(d['review']['path']=='review.md','Invalid review path'); filecheck(files,d['review'],used).decode('utf-8')
    rows={r['slotId']:r for r in start['books']}; seen=set(); proposed=0
    for r in d['covers']:
        s=r['slotId']; check(s in rows and s not in seen,f'Unknown or repeated slot: {s}'); seen.add(s); expected=rows[s]
        check(r['bookId']==expected['book']['id'],f'Book mismatch: {s}')
        for k in ['coverInputSha','expectedActiveRevision']: check(r[k]==expected[k],f'{k} mismatch: {s}')
        if r['outcome']=='proposal':
            proposed+=1; check(r['palette'] in style['palettes'],'Unknown palette')
            check(r['artwork']['path']==f'covers/{s}.png' and r['preview']['path']==f'previews/{s}.webp','Unexpected asset path')
            imagecheck(filecheck(files,r['artwork'],used),'PNG',(1024,1536),'RGB')
            imagecheck(filecheck(files,r['preview'],used),'WEBP',(640,960),'RGB')
    check(seen==set(rows),'Missing selected slots'); check(set(files)==used,'Unlisted Result files')
    return proposed,len(seen)-proposed

def main():
    p=argparse.ArgumentParser(); p.add_argument('startup'); p.add_argument('result',nargs='?'); p.add_argument('--require-live',action='store_true'); a=p.parse_args()
    start,style,h=validate_startup(safe_zip(a.startup)); check(not a.require_live or start['origin']=='live','Offline pilot is not eligible for live intake')
    print(f"STARTUP OK: {len(start['books'])} books; origin={start['origin']}")
    if a.result:
        proposed,skipped=validate_result(safe_zip(a.result),start,style,h); print(f'RESULT OK: {proposed} proposals, {skipped} skipped')
    print('Structural validation only; no live registry or visual QA performed.')
if __name__=='__main__':
    try: main()
    except Exception as e: raise SystemExit(f'INVALID: {e}')

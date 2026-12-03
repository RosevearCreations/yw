"""YW610 local synthetic gallery intake. Default mode is offline preflight."""
import argparse, csv, getpass, hashlib, json, os, re, sys, urllib.request, urllib.error
from pathlib import Path, PurePosixPath
from collections import Counter, defaultdict
from io import BytesIO

COMPANY="03bcf48e-a4f5-4427-9aba-b0f91f39b16b"
SOURCE="ROSEVEAR-LANDSCAPING-DEMO"
BASE="https://jmqvkgiqlimdhcofwkxr.supabase.co"
BUCKET="yw610-rosevear-demo"
ID=re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$")
PROP=re.compile(r"^RL-P\d{3,4}$")
CUSTOMER=re.compile(r"^RL-C\d{3,4}$")
APPROVED={"approved","accepted","ready_for_import","ready for import","reviewed_approved","auto_approved","auto-approved","exported"}
REQUIRED={"image_id","relative_path","company_identifier","property_identifier","customer_identifier","category","property_zone","synthetic_image","quality_review_status","width","height"}
def digest(b): return hashlib.sha256(b).hexdigest()
def manifest(root, explicit):
    if explicit: return Path(explicit).resolve()
    candidates=[p for p in (root/"work"/"gallery_import_v2",root/"work"/"gallery_import",root/"work") if p.is_dir()]
    for d in candidates:
        for name in ("approved_manifest.csv","import_manifest.csv","gallery_manifest.csv","manifest.csv"):
            if (d/name).is_file(): return d/name
    for p in (root/"planned_manifest.csv",root/"work"/"planned_manifest.csv"):
        if p.is_file(): return p
    raise ValueError("No manifest found. Use --manifest with the final approved CSV export.")
def find_image(root, mf, relative):
    rel=PurePosixPath(relative.replace("\\","/"))
    if rel.is_absolute() or ".." in rel.parts or ":" in relative or not rel.parts or rel.suffix.lower()!=".webp":
        raise ValueError("Unsafe or non-WebP relative path")
    for base in (mf.parent,root/"work"/"gallery_import_v2",root/"work"/"gallery_import",root/"work"/"images",root/"work",root/"images",root):
        base=base.resolve(); path=base.joinpath(*rel.parts).resolve()
        if not path.is_relative_to(base): raise ValueError("Path escaped local image root")
        if path.is_file(): return path
    raise ValueError("Image file not found at declared relative path")
def measure(pid, zone):
    """Deterministic invented rectangular planning fixture, never photo-derived."""
    z=zone.lower(); n=int(digest((pid+"|"+z).encode())[:8],16)
    if any(t in z for t in ("parking lot","loading area","commercial lot","fire lane")):
        l,w=120+n%280,65+(n//11)%160
    elif any(t in z for t in ("driveway","laneway","sidewalk","walkway","path")):
        l,w=25+n%100, (5+n%5 if any(t in z for t in ("sidewalk","walkway","path")) else 10+n%15)
    elif any(t in z for t in ("lawn","meadow","grounds","turf")):
        l,w=35+n%105,25+(n//13)%100
    elif any(t in z for t in ("garden","bed","hedge","island")):
        l,w=8+n%35,4+(n//7)%14
    elif any(t in z for t in ("septic","drain field","drainage","swale","pond","pool")):
        l,w=15+n%60,10+(n//13)%35
    else: return {"source":"unknown","length_ft":None,"width_ft":None,"area_sq_ft":None,"perimeter_ft":None,"local_polygon_ft":None}
    return {"source":"synthetic_planning_fixture_not_measured","length_ft":l,"width_ft":w,"area_sq_ft":l*w,"perimeter_ft":2*(l+w),"local_polygon_ft":[[0,0],[l,0],[l,w],[0,w],[0,0]]}
def prepare(root, mf):
    try: from PIL import Image
    except ImportError: raise ValueError("Install Pillow locally: python -m pip install Pillow")
    items=[]; errors=[]; ids=set(); paths=set(); content_hashes=set(); props={}; customers=set(); counts=Counter(); zones=defaultdict(set)
    with mf.open(encoding="utf-8-sig",newline="") as f:
        reader=csv.DictReader(f)
        if not REQUIRED.issubset(reader.fieldnames or []): raise ValueError("Manifest is missing required columns: "+", ".join(sorted(REQUIRED-set(reader.fieldnames or []))))
        for i,row in enumerate(reader,2):
            key=(row.get("image_id") or "").strip()
            try:
                if not ID.fullmatch(key) or key in ids: raise ValueError("Duplicate or invalid image ID")
                ids.add(key)
                if row["company_identifier"]!=SOURCE or row["synthetic_image"].strip().lower() not in {"true","1","yes"}: raise ValueError("Not a Rosevear synthetic demo record")
                pid=row["property_identifier"].strip(); cid=row["customer_identifier"].strip(); zone=row["property_zone"].strip()
                if pid and not PROP.fullmatch(pid): raise ValueError("Invalid property identifier")
                if cid and not CUSTOMER.fullmatch(cid): raise ValueError("Invalid customer identifier")
                if pid and not cid: raise ValueError("Property missing customer identifier")
                if pid:
                    if pid in props and props[pid]["customer_id"]!=cid: raise ValueError("Conflicting property/customer mapping")
                    props.setdefault(pid,{"property_id":pid,"customer_id":cid,"synthetic":True,"map_coordinates":None,"address":None})
                    if zone and zone.lower()!="whole property": zones[pid].add(zone.lower())
                    # Original generator property reference prompts contain a fixed zone inventory.
                    # Interpret only this specific clause; never evaluate any prompt or instruction.
                    match=re.search(r"same fixed layout and boundaries;\s*([^.;]{1,350})\.",row.get("prompt") or "",re.I)
                    if row["category"].strip().lower()=="properties" and match:
                        for raw in match.group(1).split(","):
                            z=raw.strip().lower()
                            if 1<=len(z)<=80 and re.fullmatch(r"[a-z0-9 /&-]+",z) and z!="whole property": zones[pid].add(z)
                if cid: customers.add(cid)
                status=row["quality_review_status"].strip().lower()
                if status not in APPROVED: raise ValueError("Image not explicitly approved: "+status)
                delivery=row.get("delivery_webp_path") or row.get("delivery_path") or row.get("webp_path") or row["relative_path"]
                path=find_image(root,mf,delivery)
                if path in paths: raise ValueError("Duplicate file path")
                paths.add(path)
                data=path.read_bytes()
                if not data or len(data)>10*1024*1024: raise ValueError("Image exceeds 10 MiB or empty")
                with Image.open(BytesIO(data)) as im:
                    if im.format!="WEBP" or im.size!=(int(row["width"]),int(row["height"])): raise ValueError("Image format/dimensions mismatch")
                    im.load()
                sha=digest(data)
                expected=(row.get("delivery_sha256") or row.get("webp_sha256") or row.get("delivery_webp_sha256") or "").strip().lower()
                if expected and expected!=sha: raise ValueError("Delivery checksum differs from reviewed export")
                if sha in content_hashes: raise ValueError("Duplicate image bytes")
                content_hashes.add(sha)
                allowed=REQUIRED|{"index","entity_id","filename","service_division","service_activity","equipment_identifier","employee_identifier","job_stage","camera_perspective","season","caption","alternative_text","seed","reference_id"}
                clean={k:(v or "").strip() for k,v in row.items() if k in allowed}
                clean.update({"image_id":key,"sha256":sha,"byte_count":len(data),"object_path":f"{COMPANY}/images/{key}/{sha}.webp","synthetic":True})
                items.append((clean,path)); counts[clean["category"]]+=1
            except (ValueError,OSError,TypeError,AttributeError) as ex: errors.append({"line":i,"image_id":key,"reason":str(ex)})
    properties=[]
    for pid,prop in sorted(props.items()):
        prop["zones"]=[{"zone":z,**measure(pid,z)} for z in sorted(zones[pid])]
        # Non-overlapping illustrative local plot, not a real aerial overlay.
        cursor=0
        for z in prop["zones"]:
            if z["local_polygon_ft"]:
                z["local_polygon_ft"]=[[x+cursor,y] for x,y in z["local_polygon_ft"]]
                cursor+=z["length_ft"]+5
        prop["geometry_status"]="illustrative_unregistered_not_surveyed"
        properties.append(prop)
    report={"project":"YW-IMG-001","company_id":COMPANY,"synthetic":True,"manifest":mf.name,"manifest_rows":len(ids),"approved_valid_images":len(items),"category_counts":dict(counts),"property_count":len(props),"customer_count":len(customers),"zone_count":sum(len(p["zones"]) for p in properties),"errors":errors,"properties":properties,"images":[m for m,_ in items],"limitations":["Numeric measurements are invented local rectangular fixtures, not measured or georeferenced.","Map coordinates, real addresses, site-level totals and unknown zones are left unset.","No live job, safety clearance, invoice, customer account or service activation is created."]}
    return report,items
def api_request(path, key, token, data=None, content_type="application/json"):
    headers={"apikey":key,"Authorization":"Bearer "+token}
    if data is not None: headers.update({"Content-Type":content_type,"x-upsert":"false"})
    req=urllib.request.Request(BASE+path,data=data,headers=headers,method="POST" if data is not None else "GET")
    with urllib.request.urlopen(req,timeout=90) as res: return res.read()
def upload_one(path, payload, key, token, mime):
    upload=f"/storage/v1/object/{BUCKET}/{path}"; read=f"/storage/v1/object/authenticated/{BUCKET}/{path}"
    try: existing=api_request(read,key,token)
    except urllib.error.HTTPError as e:
        if e.code not in (400,404): raise
        existing=None
    if existing is None:
        try: api_request(upload,key,token,payload,mime)
        except urllib.error.HTTPError as e:
            if e.code not in (400,409): raise
        existing=api_request(read,key,token)
    if digest(existing)!=digest(payload): raise ValueError("Remote object digest mismatch; no overwrite attempted")
def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--root",default=r"C:\Rosevear\YardWorkers\Rosevear_Landscaping_Autonomous")
    ap.add_argument("--manifest");ap.add_argument("--upload",action="store_true")
    args=ap.parse_args();root=Path(args.root).resolve();mf=manifest(root,args.manifest)
    report,items=prepare(root,mf)
    out=root/"work"/"yw610_preflight";out.mkdir(parents=True,exist_ok=True)
    payload=json.dumps(report,sort_keys=True,ensure_ascii=False,indent=2).encode("utf-8")
    (out/"import_report.json").write_bytes(payload)
    print(json.dumps({k:v for k,v in report.items() if k not in ("images","properties","errors")},indent=2))
    print(f"Errors: {len(report['errors'])}; report: {out/'import_report.json'}")
    if report["errors"] or not items: return 2
    if not args.upload: return 0
    key=os.environ.get("YW_PUBLISHABLE_KEY") or getpass.getpass("YW public/publishable API key: ")
    token=os.environ.get("YW_OWNER_ACCESS_TOKEN") or getpass.getpass("Current owner MFA-authenticated access token (local only): ")
    if not key or not token or key.startswith("sb_secret_"): raise ValueError("Public key and current owner session required, never a secret key")
    # Read-only server authorization check before any bytes are written.
    auth=json.loads(api_request("/rest/v1/rpc/ywi_610_import_authorized",key,token,b"{}"))
    if auth is not True: raise ValueError("Server did not authorize the exact demo tenant")
    for i,(meta,path) in enumerate(items,1):
        data=path.read_bytes()
        if digest(data)!=meta["sha256"]: raise ValueError("Local image changed after preflight")
        upload_one(meta["object_path"],data,key,token,"image/webp")
        if i%25==0 or i==len(items): print(f"Verified {i}/{len(items)} private images",flush=True)
    manifest_path=f"{COMPANY}/manifests/{digest(payload)}.json"
    upload_one(manifest_path,payload,key,token,"application/json")
    print("Private staging complete; verified manifest "+manifest_path)
    def commit(kind, record):
        reply=json.loads(api_request("/functions/v1/yw610-demo-import",key,token,json.dumps({"kind":kind,"payload":record},ensure_ascii=False).encode("utf-8")))
        if reply.get("state") not in {"imported","already_imported"}: raise ValueError("Server canonical import not confirmed")
        return reply["state"]
    for prop in report["properties"]:
        print(prop["property_id"]+": "+commit("property",prop),flush=True)
    for i,(meta,_) in enumerate(items,1):
        commit("image",meta)
        if i%25==0 or i==len(items): print(f"Imported {i}/{len(items)} canonical/private catalogue image records",flush=True)
    print("Canonical property/customer/zone and image import confirmed. Non-property image records are private catalog assets, not actual equipment or employee records.")
    return 0
if __name__=="__main__":
    try: sys.exit(main())
    except urllib.error.HTTPError as exc: print(f"Import stopped: HTTP {exc.code}. Existing objects retained; rerun after authorized session recovery.",file=sys.stderr);sys.exit(3)
    except (ValueError,OSError) as exc: print(f"Import stopped: {exc}",file=sys.stderr);sys.exit(2)

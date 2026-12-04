import csv, tempfile, unittest, sys
from pathlib import Path
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/"scripts"))
import yw610_demo_uploader as u
class Intake(unittest.TestCase):
    def test_local_plan(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td); f=root/"front.webp"; Image.new("RGB",(32,24),"green").save(f,"WEBP")
            row={k:"" for k in u.REQUIRED}
            row.update(image_id="RL-P001-front",relative_path="front.webp",company_identifier=u.SOURCE,property_identifier="RL-P001",customer_identifier="RL-C001",category="properties",property_zone="front lawn",synthetic_image="True",quality_review_status="approved",width="32",height="24",prompt="same fixed layout and boundaries; front lawn, driveway, north garden bed. sample")
            mf=root/"manifest.csv"
            def run(rows):
                with mf.open("w",newline="",encoding="utf-8") as out:
                    writer=csv.DictWriter(out,fieldnames=list(row));writer.writeheader();writer.writerows(rows)
                return u.prepare(root,mf)
            report,items=run([row]);self.assertEqual(report["errors"],[]);self.assertEqual(len(items),1)
            self.assertEqual(report["zone_count"],3); self.assertIsNone(report["properties"][0]["map_coordinates"])
            for z in report["properties"][0]["zones"]:
                self.assertEqual(z["length_ft"]*z["width_ft"],z["area_sq_ft"])
                self.assertEqual(2*(z["length_ft"]+z["width_ft"]),z["perimeter_ft"])
            self.assertNotIn("prompt",report["images"][0])
            self.assertEqual(len(run([dict(row,quality_review_status="pending")])[0]["errors"]),1)
            self.assertEqual(len(run([dict(row,relative_path="../front.webp")])[0]["errors"]),1)
            self.assertEqual(len(run([row,row])[0]["errors"]),1)
            self.assertEqual(len(run([dict(row,company_identifier="OTHER")])[0]["errors"]),1)
            self.assertEqual(len(run([dict(row,width="99")])[0]["errors"]),1)
            self.assertEqual(len(run([dict(row,synthetic_image="false")])[0]["errors"]),1)
    def test_measure_unknown(self):
        self.assertIsNone(u.measure("RL-P001","gate")["area_sq_ft"])
if __name__=="__main__": unittest.main()

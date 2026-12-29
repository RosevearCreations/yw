import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const src=readFileSync(new URL('../js/yw927-demo.js',import.meta.url),'utf8');
const replay=vm.runInNewContext('('+src.slice(src.indexOf('function stockReplay'),src.indexOf('function mount'))+')');
const rows=[
  {
    "line": {
      "quantity": 250,
      "synthetic": true,
      "dataset_id": "RL-OPS-2026-V1",
      "fixture_id": "RL-DEMO-POL-0001",
      "freight_cad": "12.00",
      "material_ref": "RL-DEMO-MAT-0001",
      "unit_cost_cad": "38.00",
      "line_subtotal_cad": "9500.00",
      "purchase_order_ref": "RL-DEMO-PO-0001"
    },
    "issues": [
      {
        "id": "RL-DEMO-ISS-0001",
        "job": "RL-DEMO-WO-0001",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0002",
        "job": "RL-DEMO-WO-0002",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0003",
        "job": "RL-DEMO-WO-0003",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0007",
        "job": "RL-DEMO-WO-0009",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0008",
        "job": "RL-DEMO-WO-0010",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0009",
        "job": "RL-DEMO-WO-0011",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0016",
        "job": "RL-DEMO-WO-0020",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0017",
        "job": "RL-DEMO-WO-0021",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0018",
        "job": "RL-DEMO-WO-0022",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0025",
        "job": "RL-DEMO-WO-0031",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0026",
        "job": "RL-DEMO-WO-0032",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0027",
        "job": "RL-DEMO-WO-0033",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0034",
        "job": "RL-DEMO-WO-0043",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0035",
        "job": "RL-DEMO-WO-0044",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0036",
        "job": "RL-DEMO-WO-0045",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0040",
        "job": "RL-DEMO-WO-0050",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0041",
        "job": "RL-DEMO-WO-0051",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0042",
        "job": "RL-DEMO-WO-0052",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0052",
        "job": "RL-DEMO-WO-0065",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0053",
        "job": "RL-DEMO-WO-0066",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0054",
        "job": "RL-DEMO-WO-0067",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0058",
        "job": "RL-DEMO-WO-0073",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0059",
        "job": "RL-DEMO-WO-0074",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0060",
        "job": "RL-DEMO-WO-0075",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0067",
        "job": "RL-DEMO-WO-0084",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0068",
        "job": "RL-DEMO-WO-0085",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0069",
        "job": "RL-DEMO-WO-0086",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0076",
        "job": "RL-DEMO-WO-0095",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0077",
        "job": "RL-DEMO-WO-0096",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0078",
        "job": "RL-DEMO-WO-0097",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0103",
        "job": "RL-DEMO-WO-0129",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0104",
        "job": "RL-DEMO-WO-0130",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0105",
        "job": "RL-DEMO-WO-0131",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0124",
        "job": "RL-DEMO-WO-0155",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0125",
        "job": "RL-DEMO-WO-0156",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0126",
        "job": "RL-DEMO-WO-0157",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0133",
        "job": "RL-DEMO-WO-0166",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0134",
        "job": "RL-DEMO-WO-0167",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0135",
        "job": "RL-DEMO-WO-0168",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0163",
        "job": "RL-DEMO-WO-0204",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0164",
        "job": "RL-DEMO-WO-0205",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0165",
        "job": "RL-DEMO-WO-0206",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0172",
        "job": "RL-DEMO-WO-0215",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0173",
        "job": "RL-DEMO-WO-0216",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0174",
        "job": "RL-DEMO-WO-0217",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0181",
        "job": "RL-DEMO-WO-0226",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0182",
        "job": "RL-DEMO-WO-0227",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0183",
        "job": "RL-DEMO-WO-0228",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0190",
        "job": "RL-DEMO-WO-0238",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0191",
        "job": "RL-DEMO-WO-0239",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0192",
        "job": "RL-DEMO-WO-0240",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0220",
        "job": "RL-DEMO-WO-0275",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0221",
        "job": "RL-DEMO-WO-0276",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0222",
        "job": "RL-DEMO-WO-0277",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0235",
        "job": "RL-DEMO-WO-0294",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0236",
        "job": "RL-DEMO-WO-0295",
        "unit": "yd3",
        "quantity": 2
      },
      {
        "id": "RL-DEMO-ISS-0237",
        "job": "RL-DEMO-WO-0296",
        "unit": "yd3",
        "quantity": 2
      }
    ],
    "quotes": [
      {
        "status": "selected_fixture",
        "tax_cad": "1236.56",
        "currency": "CAD",
        "quantity": 250,
        "quoted_on": "2025-12-01",
        "synthetic": true,
        "total_cad": "10748.56",
        "dataset_id": "RL-OPS-2026-V1",
        "expires_on": "2025-12-31",
        "fixture_id": "RL-DEMO-SQ-0001",
        "freight_cad": "12.00",
        "material_ref": "RL-DEMO-MAT-0001",
        "subtotal_cad": "9512.00",
        "supplier_ref": "RL-DEMO-SUP-0001",
        "unit_cost_cad": "38.00",
        "external_order_allowed": false
      },
      {
        "status": "not_selected_fixture",
        "tax_cad": "1311.57",
        "currency": "CAD",
        "quantity": 250,
        "quoted_on": "2025-12-01",
        "synthetic": true,
        "total_cad": "11400.57",
        "dataset_id": "RL-OPS-2026-V1",
        "expires_on": "2025-12-31",
        "fixture_id": "RL-DEMO-SQ-0002",
        "freight_cad": "19.00",
        "material_ref": "RL-DEMO-MAT-0001",
        "subtotal_cad": "10089.00",
        "supplier_ref": "RL-DEMO-SUP-0008",
        "unit_cost_cad": "40.28",
        "external_order_allowed": false
      }
    ],
    "balance": {
      "unit": "yd3",
      "as_of": "2026-12-08",
      "synthetic": true,
      "dataset_id": "RL-OPS-2026-V1",
      "fixture_id": "RL-DEMO-MAT-0001",
      "material_ref": "RL-DEMO-MAT-0001",
      "issued_quantity": 114,
      "expected_on_hand": 135,
      "opening_quantity": 0,
      "received_quantity": 250,
      "adjustment_quantity": -1,
      "actual_stock_posting": false
    },
    "material": {
      "sku": "FIX-01-01",
      "unit": "yd3",
      "item_name": "Mulch",
      "synthetic": true,
      "dataset_id": "RL-OPS-2026-V1",
      "fixture_id": "RL-DEMO-MAT-0001",
      "service_key": "landscape",
      "reorder_point": 5,
      "unit_cost_cad": "38.00",
      "opening_quantity": 0,
      "reorder_quantity": 25,
      "storage_location": "DEMO Bay 1",
      "inventory_tracked": true,
      "bill_unit_price_cad": "47.50"
    },
    "purchase": {
      "status": "received_fixture",
      "tax_cad": "1236.56",
      "currency": "CAD",
      "synthetic": true,
      "total_cad": "10748.56",
      "dataset_id": "RL-OPS-2026-V1",
      "fixture_id": "RL-DEMO-PO-0001",
      "ordered_on": "2025-12-05",
      "subtotal_cad": "9512.00",
      "supplier_ref": "RL-DEMO-SUP-0001",
      "supplier_quote_ref": "RL-DEMO-SQ-0001",
      "external_order_allowed": false
    },
    "deliveries": [
      {
        "line": {
          "quantity": 125,
          "synthetic": true,
          "dataset_id": "RL-OPS-2026-V1",
          "fixture_id": "RL-DEMO-RECL-0001",
          "receipt_ref": "RL-DEMO-REC-0001",
          "material_ref": "RL-DEMO-MAT-0001",
          "unit_cost_cad": "38.00",
          "line_total_cad": "4750.00",
          "purchase_order_line_ref": "RL-DEMO-POL-0001"
        },
        "receipt": {
          "status": "received_fixture",
          "location": "DEMO Bay 1",
          "synthetic": true,
          "dataset_id": "RL-OPS-2026-V1",
          "fixture_id": "RL-DEMO-REC-0001",
          "received_on": "2025-12-15",
          "supplier_ref": "RL-DEMO-SUP-0001",
          "purchase_order_ref": "RL-DEMO-PO-0001"
        }
      },
      {
        "line": {
          "quantity": 125,
          "synthetic": true,
          "dataset_id": "RL-OPS-2026-V1",
          "fixture_id": "RL-DEMO-RECL-0002",
          "receipt_ref": "RL-DEMO-REC-0002",
          "material_ref": "RL-DEMO-MAT-0001",
          "unit_cost_cad": "38.00",
          "line_total_cad": "4750.00",
          "purchase_order_line_ref": "RL-DEMO-POL-0001"
        },
        "receipt": {
          "status": "received_fixture",
          "location": "DEMO Bay 1",
          "synthetic": true,
          "dataset_id": "RL-OPS-2026-V1",
          "fixture_id": "RL-DEMO-REC-0002",
          "received_on": "2025-12-20",
          "supplier_ref": "RL-DEMO-SUP-0001",
          "purchase_order_ref": "RL-DEMO-PO-0001"
        }
      }
    ],
    "adjustments": [
      {
        "reason": "Simulated cycle-count variance",
        "status": "approved_fixture",
        "synthetic": true,
        "dataset_id": "RL-OPS-2026-V1",
        "fixture_id": "RL-DEMO-ADJ-0001",
        "recorded_on": "2026-12-01",
        "material_ref": "RL-DEMO-MAT-0001",
        "quantity_delta": -1,
        "posting_allowed": false
      }
    ]
  }
];
for(const x of rows){
 const r=replay(x);
 assert.equal(r.receive(x.deliveries[0]),false);
 const bad=structuredClone(x.deliveries[0]);bad.line.fixture_id+='-dup';
 assert.throws(()=>r.receive(bad),/Excess receipt/);
 assert.throws(()=>r.project(r.available+1),/Insufficient stock/);
 assert.throws(()=>r.project(0),/Insufficient stock/);
 if(r.available>0)assert.equal(r.project(1),r.available-1);
 for(const mutate of [y=>y.purchase.ordered_on='2026-12-29',y=>y.deliveries[0].receipt.supplier_ref='other',y=>y.line.quantity++,y=>y.balance.expected_on_hand++,y=>y.quotes[0].external_order_allowed=true,y=>y.balance.actual_stock_posting=true,y=>y.purchase.external_order_allowed=true]){
  const changed=structuredClone(x);mutate(changed);assert.throws(()=>replay(changed));
 }
}
console.log(rows.length,'stock reviews passed');
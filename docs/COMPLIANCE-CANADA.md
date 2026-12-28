# Canadian documentation requirements

PestSentry encodes each province's record-keeping rules as data in `backend/src/config/provinces.js`. This note records what each rule set is based on and how far it has been verified. **It is product research, not legal advice.** Confirm with the provincial regulator before telling customers a record is inspection-ready.

## Federal baseline

Pest control products in Canada are registered under the federal **Pest Control Products Act** and carry a **PCP registration number** on the label ("Reg. No."). Provincial records identify products by that number. PestSentry requires it on every product line and warns when it is not 3 to 6 digits.

## Ontario: Pesticides Act, O. Reg. 63/09 (rule set status: partially verified)

What the regulation text supports (checked against e-Laws / CanLII):

- An extermination record must be kept **at least 2 years** after the extermination is complete → `retentionYears: 2`.
- The record must cover **each location where the pesticide was placed** → required `locations` on every product line.
- The **street address or legal description** of the property → required site address.
- Products are identified by **name and PCP registration number** → both required.

Encoded as required, based on common practice and secondary sources (confirm against the "Form of records" section and the extermination provisions of O. Reg. 63/09):

- unique job number, date and start time, target pest
- technician (exterminator / technician) licence number, operator licence number
- amount applied, unit and method on every product line

Encoded as **recommended** (they produce warnings, never block completion): postal code, finish time, customer name, customer precautions, inspection findings, customer signature.

Primary sources:
- O. Reg. 63/09: https://www.ontario.ca/laws/regulation/090063
- CanLII consolidation: https://www.canlii.org/en/on/laws/regu/o-reg-63-09/latest/o-reg-63-09.html
- Guide to pesticide licensing (Ontario): https://www.ontario.ca/page/guide-pesticide-licensing

## Other provinces and territories (rule set status: baseline)

BC, AB, SK, MB, QC, NB, NS, PE, NL, YT, NT and NU use the **Canadian baseline**: the same required fields as Ontario, with a conservative **3-year** retention. Each is marked `verified: 'baseline'`, and the Settings page tells the customer so.

To verify a province: read its regulation, then edit its entry in `provinces.js` (retention years, extra required fields, `verified: 'partial' | 'full'`, `authority`, `notes`). No code changes are needed. Suggested order by market size: **BC** (Integrated Pest Management Act and Regulation), **Québec** (Code de gestion des pesticides; a French report is likely also needed), **Alberta**.

## Not covered yet

- Structural fumigation gas-concentration records (Ontario requires these separately for fumigations).
- Wood-destroying-organism inspection forms.
- Annual reporting to regulators (where required) — records can be exported from the database; a report export is a natural next feature.

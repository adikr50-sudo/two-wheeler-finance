import React, { useCallback, useEffect, useState } from 'react';

const endpoint = (base, path) => (base.endsWith('/') ? base.slice(0,-1) : base) + path;

export default function AdminPanel({ apiBase, token }) {
  const [batches,setBatches]=useState([]);
  const [rows,setRows]=useState([]);
  const [pendingPrices,setPendingPrices]=useState([]);
  const [pendingShowrooms,setPendingShowrooms]=useState([]);
  const [pendingOffers,setPendingOffers]=useState([]);
  const [selectedBatch,setSelectedBatch]=useState('');
  const [sourceName,setSourceName]=useState('');
  const [sourceUrl,setSourceUrl]=useState('');
  const [sourceLicense,setSourceLicense]=useState('');
  const [notes,setNotes]=useState('');
  const [rowsJson,setRowsJson]=useState(`[\n  { "entityType": "brand", "rawRecord": { "name": "Example Motors" } }\n]`);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [authorized,setAuthorized]=useState(null);

  const request=useCallback(async(path,options={})=>{
    const response=await fetch(endpoint(apiBase,path),{
      ...options,
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+token,...options.headers}
    });
    const data=await response.json().catch(()=>({error:'Invalid server response'}));
    if(!response.ok) throw new Error(data.error||'Admin request failed');
    return data;
  },[apiBase,token]);

  const loadBatches=useCallback(async()=>{
    const data=await request('/api/admin/import-batches');
    setBatches(data.batches||[]);
    setAuthorized(true);
  },[request]);

  useEffect(()=>{
    setAuthorized(null);
    setRows([]);
    setBatches([]);
    if(!apiBase){setMessage('Live API is not configured. Admin tools are disabled.');return}
    if(!token){setMessage('Sign in with the administrator mobile account to continue.');return}
    let active=true;
    request('/api/admin/import-batches').then(data=>{
      if(active){setBatches(data.batches||[]);setAuthorized(true);setMessage('Administrator access verified.');request('/api/admin/prices/pending').then(prices=>{if(active)setPendingPrices(prices.prices||[])}).catch(error=>{if(active)setMessage(error.message)});request('/api/admin/showrooms/pending').then(data=>{if(active)setPendingShowrooms(data.showrooms||[])}).catch(error=>{if(active)setMessage(error.message)});request('/api/admin/showroom-offers/pending').then(data=>{if(active)setPendingOffers(data.offers||[])}).catch(error=>{if(active)setMessage(error.message)})}
    }).catch(error=>{
      if(active){setAuthorized(false);setMessage(error.message)}
    });
    return()=>{active=false};
  },[apiBase,token,request]);


  async function loadPendingOffers(){
    const data=await request('/api/admin/showroom-offers/pending');
    setPendingOffers(data.offers||[]);
  }

  async function decideOffer(offer,decision){
    const reviewReason=window.prompt('Explain how you checked this exact-variant showroom offer (10-500 characters):');
    if(!reviewReason)return;
    if(reviewReason.trim().length<10||reviewReason.trim().length>500){setMessage('Review explanation must be between 10 and 500 characters.');return}
    setBusy(true);setMessage('');
    try{
      await request('/api/admin/showroom-offers/'+offer.id+'/decision',{method:'POST',body:JSON.stringify({decision,reviewReason})});
      await loadPendingOffers();
      setMessage(decision==='verify'?'Showroom offer verified and audit history recorded.':'Showroom offer rejected and audit history recorded.');
    }catch(error){setMessage(error.message)}
    finally{setBusy(false)}
  }

  async function loadPendingShowrooms(){
    const data=await request('/api/admin/showrooms/pending');
    setPendingShowrooms(data.showrooms||[]);
  }

  async function decideShowroom(showroom,decision){
    const reviewReason=window.prompt('Explain how you checked this showroom (10-500 characters):');
    if(!reviewReason)return;
    if(reviewReason.trim().length<10||reviewReason.trim().length>500){setMessage('Review explanation must be between 10 and 500 characters.');return}
    setBusy(true);setMessage('');
    try{
      await request('/api/admin/showrooms/'+showroom.id+'/decision',{method:'POST',body:JSON.stringify({decision,reviewReason})});
      await loadPendingShowrooms();
      setMessage(decision==='verify'?'Showroom verified and audit history recorded.':'Showroom rejected and audit history recorded.');
    }catch(error){setMessage(error.message)}
    finally{setBusy(false)}
  }

  async function loadPendingPrices(){
    const data=await request('/api/admin/prices/pending');
    setPendingPrices(data.prices||[]);
  }

  async function rejectPrice(price){
    const reviewReason=window.prompt('Explain why this price record is rejected (10-500 characters):');
    if(!reviewReason)return;
    if(reviewReason.trim().length<10||reviewReason.trim().length>500){setMessage('Rejection explanation must be between 10 and 500 characters.');return}
    setBusy(true);setMessage('');
    try{
      await request('/api/admin/prices/'+price.id+'/reject',{method:'POST',body:JSON.stringify({reviewReason})});
      await loadPendingPrices();
      setMessage('Price record rejected and audit history recorded.');
    }catch(error){setMessage(error.message)}
    finally{setBusy(false)}
  }
  async function verifyPrice(price){
    const reviewReason=window.prompt('Explain how you checked this source and price (10-500 characters):');
    if(!reviewReason)return;
    if(reviewReason.trim().length<10||reviewReason.trim().length>500){setMessage('Review explanation must be between 10 and 500 characters.');return}
    setBusy(true);setMessage('');
    try{
      await request('/api/admin/prices/'+price.id+'/verify',{method:'POST',body:JSON.stringify({reviewReason})});
      await loadPendingPrices();
      setMessage('Price verified and audit history recorded. It appears only during its validity dates.');
    }catch(error){setMessage(error.message)}
    finally{setBusy(false)}
  }
  async function createBatch(event){
    event.preventDefault();
    setBusy(true);setMessage('');
    try{
      const data=await request('/api/admin/import-batches',{method:'POST',body:JSON.stringify({sourceName,sourceUrl,sourceLicense,notes})});
      setSourceName('');setSourceUrl('');setSourceLicense('');setNotes('');
      await loadBatches();
      setSelectedBatch(data.batch.id);
      setMessage('Import batch created. Add catalogue rows for review.');
    }catch(error){setMessage(error.message)}
    finally{setBusy(false)}
  }

  async function uploadRows(event){
    event.preventDefault();
    if(!selectedBatch){setMessage('Select an import batch first.');return}
    let parsed;
    try{parsed=JSON.parse(rowsJson)}catch{setMessage('Rows JSON is not valid.');return}
    setBusy(true);setMessage('');
    try{
      const data=await request('/api/admin/import-batches/'+selectedBatch+'/rows',{method:'POST',body:JSON.stringify({rows:parsed})});
      await loadRows(selectedBatch);
      await loadBatches();
      setMessage(data.inserted+' rows added to the review queue.');
    }catch(error){setMessage(error.message)}
    finally{setBusy(false)}
  }

  async function loadRows(batchId){
    setSelectedBatch(batchId);
    setRows([]);
    try{const data=await request('/api/admin/import-batches/'+batchId+'/rows');setRows(data.rows||[])}
    catch(error){setMessage(error.message)}
  }

  async function publishBatch(){
    if(!selectedBatch){setMessage('Select an import batch first.');return}
    if(!rows.some(row=>row.status==='approved')){setMessage('No approved rows are ready to publish.');return}
    if(!window.confirm('Publish all currently approved rows in this batch? Price records will remain pending verification.'))return;
    setBusy(true);setMessage('');
    try{
      const data=await request('/api/admin/import-batches/'+selectedBatch+'/publish',{method:'POST',body:JSON.stringify({})});
      await loadRows(selectedBatch);
      await loadBatches();
      setMessage(data.publishedCount+' approved rows published. Price records remain pending verification.');
    }catch(error){setMessage(error.message)}
    finally{setBusy(false)}
  }
  async function reviewRow(row,status){
    setBusy(true);setMessage('');
    try{
      await request('/api/admin/import-rows/'+row.id+'/review',{method:'POST',body:JSON.stringify({
        status,
        ...(status==='validated'?{normalizedRecord:row.raw_record,validationErrors:[]}:{ }),
        reviewNote:status==='validated'?'Reviewed and confirmed for approval':status==='approved'?'Approved after validation':'Rejected during source review'
      })});
      await loadRows(selectedBatch);
      setMessage('Review decision saved. Approved staging rows are not automatically published.');
    }catch(error){setMessage(error.message)}
    finally{setBusy(false)}
  }

  if(!apiBase||!token||authorized!==true){
    return <section className="panel admin-panel"><div className="eyebrow">RESTRICTED AREA</div><h2>Catalogue administration</h2><p className="muted">{message||'Checking administrator access…'}</p><p className="disclaimer">Access is controlled by the server using a Firebase administrator custom claim. A normal customer login cannot access this area.</p></section>;
  }

  return <main className="admin-panel">
    <div className="eyebrow">SECURE OPERATIONS</div>
    <h2>Vehicle catalogue review</h2>
    <p className="muted">Create source-tracked import batches, stage catalogue records and record review decisions. Nothing is published automatically.</p>
    <section className="panel admin-form">
      <h3>0. India data imports & GitHub build status</h3>
      <p className="muted">Build #264 completed successfully: automated code checks, tests, web build, Android debug APK and Android App Bundle all passed. The Play Store AAB is unsigned until the upload-key secrets are configured.</p>
      <div className="admin-actions">
        <a className="outline" href="https://github.com/adikr50-sudo/two-wheeler-finance/actions/runs/50232341128" target="_blank" rel="noreferrer">Build #264 successful</a>
        <a className="outline" href="https://github.com/adikr50-sudo/two-wheeler-finance/actions" target="_blank" rel="noreferrer">All GitHub Actions</a>
        <a className="outline" href="https://github.com/adikr50-sudo/two-wheeler-finance/actions/workflows/import-india-directory.yml" target="_blank" rel="noreferrer">India location import workflow</a>
        <a className="outline" href="https://github.com/adikr50-sudo/two-wheeler-finance/blob/main/database/IMPORT_GUIDE.md" target="_blank" rel="noreferrer">CSV import guide</a>
        <a className="outline" href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Create PostgreSQL database</a>
        <a className="outline" href="https://github.com/adikr50-sudo/two-wheeler-finance/blob/main/DEPLOYMENT.md" target="_blank" rel="noreferrer">Production deployment checklist</a>
      </div>
      <p className="disclaimer">External setup still required: create a managed PostgreSQL database, add its private connection URI as GitHub Actions secret DATABASE_URL, and deploy the Node API with DATABASE_URL, FIREBASE_SERVICE_ACCOUNT_BASE64, CORS_ORIGIN and HTTPS. Then run the India location import workflow. Never paste database passwords, service-account JSON or private keys into this app, source code or chat. Set PGSSL=true only if the provider requires it.</p>
      <p className="muted">A signed Play Store bundle also requires the four PLAY_STORE_* upload-key secrets. The successful Build #264 currently confirms an installable debug APK and an unsigned AAB only. Real vehicle prices, exact variants, licensed photos and authorized showroom records must still be supplied from verified sources; sample prices are not live quotes.</p>
      <p className="muted">Showroom CSV imports require an authorized/licensed source. New showroom rows are inserted as Pending and remain hidden from customers until an administrator verifies them.</p>
    </section>
    {message&&<p className="disclaimer" role="status">{message}</p>}
    <form className="panel admin-form" onSubmit={createBatch}>
      <h3>1. Create source batch</h3>
      <label>Source / provider name</label><input required minLength="2" maxLength="160" value={sourceName} onChange={e=>setSourceName(e.target.value)} placeholder="Manufacturer catalogue / authorized provider"/>
      <label>HTTPS source page</label><input required type="url" value={sourceUrl} onChange={e=>setSourceUrl(e.target.value)} placeholder="https://example.com/catalogue"/>
      <label>License / authorization note</label><input value={sourceLicense} onChange={e=>setSourceLicense(e.target.value)} maxLength="500" placeholder="Permission or public source terms"/>
      <label>Notes</label><textarea value={notes} onChange={e=>setNotes(e.target.value)} maxLength="2000" rows="2"/>
      <button className="primary" disabled={busy}>Create import batch</button>
    </form>
    <section className="panel admin-form">
      <h3>2. Import batch list</h3>
      <button className="outline" type="button" onClick={()=>loadBatches().catch(e=>setMessage(e.message))}>Refresh batches</button>
      {batches.length===0?<p className="muted">No import batches yet.</p>:batches.map(batch=><button type="button" className={selectedBatch===batch.id?'selected admin-batch':'admin-batch'} onClick={()=>loadRows(batch.id)} key={batch.id}><b>{batch.source_name}</b><small>{batch.status} · {batch.row_count} rows · {new Date(batch.imported_at).toLocaleString()}</small></button>)}
    </section>
    <form className="panel admin-form" onSubmit={uploadRows}>
      <h3>3. Add raw catalogue rows</h3>
      <label>Rows JSON (array; maximum 500 per request)</label>
      <div className="admin-actions"><button type="button" className="outline" onClick={()=>setRowsJson(JSON.stringify([{entityType:"image",rawRecord:{brand:"Hero",model:"Splendor Plus",image_url:"",angle_label:"Front three-quarter",sort_order:0,source_name:"",source_url:""}}],null,2))}>Use vehicle photo template</button><button type="button" className="outline" onClick={()=>setRowsJson(JSON.stringify([{entityType:"location",rawRecord:{state_code:"JH-01",state_name:"Jharkhand",district_name:"Ranchi",city_name:"Ranchi",pincode:"834001",lgd_code:"",source_name:"Ministry of Panchayati Raj - LGD",source_url:"https://lgdirectory.gov.in/"}}],null,2))}>Use location template</button><button type="button" className="outline" onClick={()=>setRowsJson(JSON.stringify([{entityType:"showroom",rawRecord:{name:"Authorized showroom name",address:"Full street address",city:"Ranchi",state:"Jharkhand",pincode:"834001",phone:"",latitude:null,longitude:null,brand_names:["Hero"],source_name:"Manufacturer dealer locator",source_url:"https://www.heromotocorp.com/"}}],null,2))}>Use showroom template</button></div>
      <p className="muted">For each exact model, add a direct HTTPS image URL and the HTTPS source page. Use only manufacturer, authorized-dealer or properly licensed photos. Empty fields must be filled before review.</p>
      <textarea rows="9" spellCheck="false" value={rowsJson} onChange={e=>setRowsJson(e.target.value)}/>
      <button className="primary" disabled={busy||!selectedBatch}>Add rows to selected batch</button>
    </form>
    <section className="panel admin-form">
      <h3>4. Review, approve and publish</h3>
      {rows.some(row=>row.status==='approved')&&<button type="button" className="primary" disabled={busy} onClick={publishBatch}>Publish approved rows</button>}
      {rows.length===0?<p className="muted">Select a batch to view its rows.</p>:rows.map(row=><article className="admin-row" key={row.id}>
        <div className="admin-row-head"><b>#{row.row_number} · {row.entity_type}</b><span>{row.status}</span></div>
        <pre>{JSON.stringify(row.raw_record,null,2)}</pre>
        {row.validation_errors?.length>0&&<p className="disclaimer">{row.validation_errors.join('; ')}</p>}
        {row.status==='pending'?<div className="admin-actions"><button type="button" className="outline" disabled={busy} onClick={()=>reviewRow(row,'rejected')}>Reject</button><button type="button" className="primary" disabled={busy} onClick={()=>reviewRow(row,'validated')}>Confirm reviewed record</button></div>:row.status==='validated'?<div className="admin-actions"><button type="button" className="outline" disabled={busy} onClick={()=>reviewRow(row,'rejected')}>Reject</button><button type="button" className="primary" disabled={busy} onClick={()=>reviewRow(row,'approved')}>Approve staging row</button></div>:row.status==='published'?<p className="muted">Published successfully.</p>:null}
      </article>)}
    </section>
    <section className="panel admin-form">
      <h3>5. Verify imported vehicle prices</h3>
      <p className="muted">Only verify after checking the original source, exact variant, city/RTO and validity period. Verification is recorded in the append-only price audit history.</p>
      <button className="outline" type="button" disabled={busy} onClick={()=>loadPendingPrices().catch(error=>setMessage(error.message))}>Refresh pending prices</button>
      {pendingPrices.length===0?<p className="muted">No pending price records.</p>:pendingPrices.map(price=><article className="admin-row" key={price.id}>
        <div className="admin-row-head"><b>{price.brand} {price.model} {price.variant_name}</b><span>{price.condition}</span></div>
        <p>{price.city_name}, {price.state_name}{price.rto_code?" · "+price.rto_code:""}</p>
        <p>Ex-showroom: ₹{Number(price.ex_showroom_price).toLocaleString("en-IN")} · Valid from {String(price.valid_from).slice(0,10)}{price.valid_until?" to "+String(price.valid_until).slice(0,10):""}</p>
        <p>Source: {price.source_name} · <a href={price.source_url} target="_blank" rel="noreferrer">Open source page</a></p>
        <div className="admin-actions"><button className="outline" type="button" disabled={busy} onClick={()=>rejectPrice(price)}>Reject record</button><button className="primary" type="button" disabled={busy} onClick={()=>verifyPrice(price)}>Verify after source check</button></div>
      </article>)}
    </section>
    <section className="panel admin-form">
      <h3>6. Verify showroom directory</h3>
      <p className="muted">Check the dealer identity, physical address, phone and original source before verification. Only verified active showrooms appear in customer nearby searches.</p>
      <button className="outline" type="button" disabled={busy} onClick={()=>loadPendingShowrooms().catch(error=>setMessage(error.message))}>Refresh pending showrooms</button>
      {pendingShowrooms.length===0?<p className="muted">No pending showroom records.</p>:pendingShowrooms.map(showroom=><article className="admin-row" key={showroom.id}>
        <div className="admin-row-head"><b>{showroom.name}</b><span>{showroom.city}, {showroom.state}</span></div>
        <p>{showroom.address}{showroom.pincode?' · '+showroom.pincode:''}</p>
        <p>{showroom.phone||'No phone supplied'}{showroom.latitude!=null&&showroom.longitude!=null?' · GPS coordinates supplied':''}</p>
        <p>Source: {showroom.source_name} · <a href={showroom.source_url} target="_blank" rel="noreferrer">Open source page</a></p>
        <div className="admin-actions"><button className="outline" type="button" disabled={busy} onClick={()=>decideShowroom(showroom,'reject')}>Reject record</button><button className="primary" type="button" disabled={busy} onClick={()=>decideShowroom(showroom,'verify')}>Verify showroom</button></div>
      </article>)}
    </section>

    <section className="panel admin-form">
      <h3>7. Verify showroom price offers</h3>
      <p className="muted">Check the exact vehicle variant, showroom, quoted amount, price type, original source and validity dates. Pending offers never appear in customer comparisons.</p>
      <button className="outline" type="button" disabled={busy} onClick={()=>loadPendingOffers().catch(error=>setMessage(error.message))}>Refresh pending offers</button>
      {pendingOffers.length===0?<p className="muted">No pending showroom offers.</p>:pendingOffers.map(offer=><article className="admin-row" key={offer.id}>
        <div className="admin-row-head"><b>{offer.brand} {offer.model} {offer.variant_name}</b><span>{offer.price_type.replace('_',' ')}</span></div>
        <p>{offer.showroom_name} · {offer.city}, {offer.state}</p>
        <p>Quoted price: ₹{Number(offer.price_amount).toLocaleString('en-IN')} · Valid from {String(offer.valid_from).slice(0,10)}{offer.valid_until?' to '+String(offer.valid_until).slice(0,10):''}</p>
        <p>Source: {offer.source_name} · <a href={offer.source_url} target="_blank" rel="noreferrer">Open source page</a></p>
        <div className="admin-actions"><button className="outline" type="button" disabled={busy} onClick={()=>decideOffer(offer,'reject')}>Reject offer</button><button className="primary" type="button" disabled={busy} onClick={()=>decideOffer(offer,'verify')}>Verify offer</button></div>
      </article>)}
    </section>
    <p className="disclaimer">A row must first be validated and approved, then published here. Imported prices stay pending verification and never appear in customer listings until separately verified. Images are activated only after an administrator approves the source and license.</p>
  </main>;
}

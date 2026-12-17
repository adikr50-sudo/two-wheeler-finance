import React, { useCallback, useEffect, useState } from 'react';

const endpoint = (base, path) => (base.endsWith('/') ? base.slice(0,-1) : base) + path;

export default function AdminPanel({ apiBase, token }) {
  const [batches,setBatches]=useState([]);
  const [rows,setRows]=useState([]);
  const [selectedBatch,setSelectedBatch]=useState('');
  const [sourceName,setSourceName]=useState('');
  const [sourceUrl,setSourceUrl]=useState('');
  const [sourceLicense,setSourceLicense]=useState('');
  const [notes,setNotes]=useState('');
  const [rowsJson,setRowsJson]=useState('[\n  { "entityType": "model", "rawRecord": { "brand": "Example", "model": "Model name" } }\n]');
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
      if(active){setBatches(data.batches||[]);setAuthorized(true);setMessage('Administrator access verified.')}
    }).catch(error=>{
      if(active){setAuthorized(false);setMessage(error.message)}
    });
    return()=>{active=false};
  },[apiBase,token,request]);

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
      <textarea rows="7" spellCheck="false" value={rowsJson} onChange={e=>setRowsJson(e.target.value)}/>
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
    <p className="disclaimer">A row must first be validated and approved, then published here. Imported prices stay pending verification and never appear in customer listings until separately verified. Images are activated only after an administrator approves the source and license.</p>
  </main>;
}

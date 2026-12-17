import React, { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';

export default function PhoneLogin({ onAuthenticated, apiBase = '' }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [verificationId, setVerificationId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [signedPhone, setSignedPhone] = useState('');
  const listenerRefs = useRef([]);

  useEffect(() => {
    let active = true;
    if (!Capacitor.isNativePlatform()) return () => {};
    FirebaseAuthentication.getCurrentUser().then(async ({ user }) => {
      if (!active || !user) return;
      const { token } = await FirebaseAuthentication.getIdToken();
      if (!active) return;
      setSignedPhone(user.phoneNumber || '');
      onAuthenticated({ phoneNumber: user.phoneNumber || '', token });
    }).catch(() => {});
    return () => {
      active = false;
      listenerRefs.current.forEach(listener => listener.remove());
      listenerRefs.current = [];
    };
  }, [onAuthenticated]);

  async function sendCode(event) {
    event.preventDefault();
    if (!/^[6-9]\d{9}$/.test(phone)) {
      setMessage('Sahi 10-digit Indian mobile number daalein.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      listenerRefs.current.forEach(listener => listener.remove());
      listenerRefs.current = [];
      const sentListener = await FirebaseAuthentication.addListener('phoneCodeSent', event => {
        setVerificationId(event.verificationId);
        setMessage('OTP SMS bhej diya gaya hai. SMS mein mila code daalein.');
        setBusy(false);
      });
      const completeListener = await FirebaseAuthentication.addListener('phoneVerificationCompleted', async event => {
        try {
          const { token } = await FirebaseAuthentication.getIdToken();
          const user = event.result?.user;
          const verifiedPhone = user?.phoneNumber || '+91' + phone;
          setSignedPhone(verifiedPhone);
          onAuthenticated({ phoneNumber: verifiedPhone, token });
          setMessage('Mobile number verify ho gaya.');
        } catch {
          setMessage('Verification ho gaya, lekin secure session nahi mil paya. Dobara login karein.');
        } finally {
          setBusy(false);
        }
      });
      const failedListener = await FirebaseAuthentication.addListener('phoneVerificationFailed', event => {
        setVerificationId('');
        setCode('');
        setMessage(event?.message || 'OTP verification fail ho gaya. Number check karke dobara koshish karein.');
        setBusy(false);
      });
      listenerRefs.current = [sentListener, completeListener, failedListener];
      setMessage('OTP verification shuru ho raha hai…');
      await FirebaseAuthentication.signInWithPhoneNumber({ phoneNumber: '+91' + phone });
    } catch (error) {
      setMessage(error?.message || 'OTP bhejne mein dikkat hui. Thodi der baad dobara koshish karein.');
      setBusy(false);
    }
  }

  async function verifyCode(event) {
    event.preventDefault();
    if (!verificationId || !/^\d{6}$/.test(code)) {
      setMessage('6-digit OTP daalein.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const result = await FirebaseAuthentication.confirmVerificationCode({
        verificationId,
        verificationCode: code
      });
      const { token } = await FirebaseAuthentication.getIdToken();
      const verifiedPhone = result.user?.phoneNumber || '+91' + phone;
      setSignedPhone(verifiedPhone);
      onAuthenticated({ phoneNumber: verifiedPhone, token });
      setVerificationId('');
      setCode('');
      setMessage('Mobile number verify ho gaya.');
    } catch (error) {
      setMessage(error?.message || 'OTP galat ya expire ho gaya. Naya OTP mangayein.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteEnquiryData() {
    if (!apiBase || !window.confirm('Delete all saved loan enquiry records linked to this verified mobile number? This cannot be undone.')) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch((apiBase.endsWith('/') ? apiBase.slice(0,-1) : apiBase) + '/api/account/enquiries', {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + (await FirebaseAuthentication.getIdToken()).token }
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to delete enquiry records.');
      setMessage(data.deletedCount + ' saved enquiry record(s) deleted.');
    } catch (error) {
      setMessage(error.message || 'Unable to delete enquiry records.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    try {
      await FirebaseAuthentication.signOut();
      setSignedPhone('');
      onAuthenticated(null);
      setMessage('Aap sign out ho gaye hain.');
    } catch {
      setMessage('Sign out nahi ho paya. Dobara koshish karein.');
    } finally {
      setBusy(false);
    }
  }

  if (!Capacitor.isNativePlatform()) {
    return <section className="panel auth-panel"><h2>Mobile number login</h2><p>OTP login Android app mein native Firebase verification ke saath enable hoga. Web login tab tak band hai jab tak web reCAPTCHA configuration complete nahi hoti.</p></section>;
  }

  if (signedPhone) {
    return <section className="panel auth-panel"><h2>Mobile verified</h2><p>Signed in as <b>{signedPhone}</b></p><button className="outline" type="button" disabled={busy} onClick={signOut}>Sign out</button>{apiBase&&<button className="outline" type="button" disabled={busy} onClick={deleteEnquiryData}>Delete my saved enquiry data</button>}{message&&<p role="status">{message}</p>}</section>;
  }

  return <section className="panel auth-panel">
    <h2>Mobile number se login</h2>
    <p>Apna number verify karne ke liye SMS OTP mangayein. OTP kisi ke saath share na karein.</p>
    {!verificationId ? <form onSubmit={sendCode}>
      <label htmlFor="login-phone">10-digit mobile number</label>
      <input id="login-phone" inputMode="numeric" autoComplete="tel-national" maxLength="10" value={phone} onChange={event=>setPhone(event.target.value.replace(/\D/g,''))} placeholder="9876543210" required />
      <button className="primary full" disabled={busy}>{busy?'OTP bheja ja raha hai…':'Send OTP'}</button>
    </form> : <form onSubmit={verifyCode}>
      <label htmlFor="login-otp">6-digit OTP</label>
      <input id="login-otp" inputMode="numeric" autoComplete="one-time-code" maxLength="6" value={code} onChange={event=>setCode(event.target.value.replace(/\D/g,''))} placeholder="Enter OTP" required />
      <button className="primary full" disabled={busy}>{busy?'Verify ho raha hai…':'Verify & Login'}</button>
      <button className="outline full" type="button" disabled={busy} onClick={()=>{setVerificationId('');setCode('');setMessage('Naya OTP mangane ke liye number dobara daalein.')}}>Change number / resend</button>
    </form>}
    {message&&<p role="status" className="auth-message">{message}</p>}
  </section>;
}

import { useEffect } from 'react';
export function Toast({message,onClose}:{message:string|null;onClose:()=>void}){useEffect(()=>{if(!message)return;const timer=setTimeout(onClose,5000);return()=>clearTimeout(timer);},[message,onClose]);if(!message)return null;return <div className="toast" role="status">{message}<button onClick={onClose} aria-label="Dismiss">×</button></div>;}

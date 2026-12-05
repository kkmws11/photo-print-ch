import { useEffect, useRef } from 'react';
import QRCode from 'qrcode';
export function QR({value,size=220}:{value:string;size?:number}){const ref=useRef<HTMLCanvasElement>(null);useEffect(()=>{if(ref.current)void QRCode.toCanvas(ref.current,value,{width:size,margin:2,color:{dark:'#171717',light:'#ffffff'},errorCorrectionLevel:'M'});},[value,size]);return <canvas ref={ref} aria-label="QR code for photo download"/>;}

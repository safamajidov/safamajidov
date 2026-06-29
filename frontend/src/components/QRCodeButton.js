import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { QrCode, Printer } from '@phosphor-icons/react';
import Modal from './Modal';

function QRCodeButton({ resourceType, resourceId, label }) {
  const { api } = useAuth();
  const [open, setOpen] = useState(false);
  const [imgUrl, setImgUrl] = useState(null);

  const showQR = async () => {
    setOpen(true);
    try {
      const ep = resourceType === 'asset' ? `/api/qr/asset/${resourceId}`
               : resourceType === 'work-order' ? `/api/qr/work-order/${resourceId}`
               : `/api/qr/part/${resourceId}`;
      const response = await api.get(ep, { responseType: 'blob' });
      setImgUrl(window.URL.createObjectURL(response.data));
    } catch (err) {
      alert('Failed to generate QR code');
      setOpen(false);
    }
  };

  const handlePrint = () => {
    const w = window.open('', '_blank');
    w.document.write(`
      <html><head><title>QR: ${resourceId}</title>
      <style>body{font-family:sans-serif;text-align:center;padding:40px;}
      img{max-width:400px;}h2{margin:8px 0;}p{color:#666;}</style>
      </head><body>
      <h2>${label || resourceId}</h2>
      <p>Type: ${resourceType}</p>
      <img src="${imgUrl}" />
      <p style="margin-top:20px;font-size:11px;color:#999;">CMMS GLENSOL</p>
      </body></html>
    `);
    w.document.close();
    setTimeout(() => w.print(), 500);
  };

  return (
    <>
      <button onClick={showQR} className="p-1.5 text-zinc-400 hover:text-yellow-400 transition-colors" title="Show QR Code" data-testid={`qr-btn-${resourceId}`}>
        <QrCode size={16} />
      </button>
      
      <Modal isOpen={open} onClose={() => { if (imgUrl) window.URL.revokeObjectURL(imgUrl); setOpen(false); setImgUrl(null); }} title={`QR Code: ${resourceId}`} size="sm">
        <div className="flex flex-col items-center gap-4">
          {imgUrl ? (
            <>
              <div className="bg-white p-4">
                <img src={imgUrl} alt="QR Code" className="block" style={{ width: 280, height: 280 }} />
              </div>
              <button onClick={handlePrint} className="btn-primary flex items-center gap-2" data-testid="print-qr-btn">
                <Printer size={16} /> Print
              </button>
            </>
          ) : (
            <p className="text-zinc-400 text-sm">Generating QR code...</p>
          )}
        </div>
      </Modal>
    </>
  );
}

export default QRCodeButton;

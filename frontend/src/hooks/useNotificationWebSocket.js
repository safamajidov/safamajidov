import { useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { toast } from 'sonner';

/**
 * Hook that opens a WebSocket connection for real-time notifications.
 * Re-uses the JWT access_token cookie (we also pass it as query param since
 * browsers do not include cookies on WS in all environments).
 */
export function useNotificationWebSocket(onNotification) {
  const { user } = useAuth();
  const wsRef = useRef(null);
  const reconnectRef = useRef(0);

  useEffect(() => {
    if (!user) return;
    let active = true;

    const connect = async () => {
      try {
        // get a short-lived token via /me - cookies should be in place
        const tokenResp = await fetch(`${process.env.REACT_APP_BACKEND_URL}/api/auth/ws-token`, {
          credentials: 'include'
        }).catch(() => null);
        
        let token = null;
        if (tokenResp && tokenResp.ok) {
          const j = await tokenResp.json();
          token = j.token;
        }
        
        // Fallback: read from cookie directly (httpOnly cookies are NOT accessible from JS, so skip if no token)
        if (!token) {
          // We use polling fallback instead
          return;
        }
        
        const wsUrl = (process.env.REACT_APP_BACKEND_URL || '').replace(/^https?:/, (m) => m === 'https:' ? 'wss:' : 'ws:');
        const ws = new WebSocket(`${wsUrl}/api/ws/notifications?token=${encodeURIComponent(token)}`);
        wsRef.current = ws;
        
        ws.onopen = () => { reconnectRef.current = 0; };
        ws.onmessage = (e) => {
          try {
            const msg = JSON.parse(e.data);
            if (msg.event === 'notification' && msg.data) {
              onNotification?.(msg.data);
              if (msg.data.severity === 'danger') {
                toast.error(msg.data.title, { description: msg.data.message });
              } else if (msg.data.severity === 'warning') {
                toast.warning(msg.data.title, { description: msg.data.message });
              } else {
                toast.info(msg.data.title, { description: msg.data.message });
              }
            } else if (msg.event === 'chat_message') {
              // Dispatch a custom DOM event so ChatWidget can refresh
              window.dispatchEvent(new CustomEvent('cmms:chat_message', { detail: msg.payload }));
              if (msg.payload?.is_system) {
                toast.warning('System message', { description: msg.payload.body });
              } else {
                toast.info(`New message from ${msg.payload?.from_user || 'user'}`, { description: msg.payload?.body?.slice(0, 80) });
              }
            }
          } catch (parseErr) { console.warn('WS parse failed', parseErr); }
        };
        ws.onclose = () => {
          if (!active) return;
          reconnectRef.current = Math.min(reconnectRef.current + 1, 5);
          setTimeout(connect, 1000 * Math.pow(2, reconnectRef.current));
        };
        ws.onerror = () => { try { ws.close(); } catch (closeErr) { console.warn('WS close on error failed', closeErr); } };
      } catch (e) { console.warn('WS connect failed, falling back to polling', e); }
    };
    
    connect();
    
    return () => {
      active = false;
      if (wsRef.current) {
        try { wsRef.current.close(); } catch (e) { console.warn('WS cleanup close failed', e); }
      }
    };
  }, [user]);
}

import React, { useEffect, useState } from 'react';
import { api } from '../api/client';

// Round profile picture. If the user has uploaded one it is fetched with their login (the file is private);
// otherwise the initials are shown. `version` changes after an upload/removal so the picture refreshes.
export default function Avatar({ user, size = 36, version = 0, src: forcedSrc, ring = false, fontSize }) {
  const [src, setSrc] = useState(null);
  const hasAvatar = !!user?.has_avatar;

  useEffect(() => {
    if (forcedSrc !== undefined || !hasAvatar) return undefined;
    let url = null;
    let cancelled = false;
    api.getAvatarBlob().then((u) => { url = u; if (!cancelled) setSrc(u); }).catch(() => { if (!cancelled) setSrc(null); });
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };   // free the memory when it changes
  }, [hasAvatar, version, forcedSrc]);

  const shown = forcedSrc !== undefined ? forcedSrc : (hasAvatar ? src : null);
  const initials = ((user?.first_name?.[0] || user?.username?.[0] || 'U') + (user?.last_name?.[0] || '')).toUpperCase();

  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', overflow: 'hidden', flexShrink: 0,
      background: 'var(--navy)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontWeight: 800, fontSize: fontSize || Math.round(size * 0.36),
      border: ring ? '3px solid var(--teal)' : 'none'
    }}>
      {shown ? <img src={shown} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initials}
    </div>
  );
}
import React from 'react';

const SCRIPT = 'https://accounts.google.com/gsi/client';
let loading;
const loadGoogle = () => {
  loading ??= new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = SCRIPT;
    tag.async = true;
    tag.onload = () => resolve(window.google);
    tag.onerror = () => { loading = undefined; tag.remove(); reject(new Error('Google sign-in could not load')); };
    document.head.appendChild(tag);
  });
  return loading;
};

/** Google's own "Continue with Google" button. Calls onCredential with a signed token. */
export default function GoogleButton({ clientId, onCredential }) {
  const holder = React.useRef(null);
  const callback = React.useRef(onCredential);
  React.useEffect(() => { callback.current = onCredential; }, [onCredential]);

  React.useEffect(() => {
    let active = true;
    loadGoogle()
      .then((google) => {
        if (!active || !holder.current) return;
        google.accounts.id.initialize({ client_id: clientId, callback: ({ credential }) => callback.current(credential) });
        google.accounts.id.renderButton(holder.current, {
          theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with',
          width: Math.min(holder.current.offsetWidth, 400)
        });
      })
      .catch((err) => console.error(err.message)); // email sign-in still works
    return () => { active = false; };
  }, [clientId]);

  return <div ref={holder} className="w-full min-h-11 flex justify-center" />;
}

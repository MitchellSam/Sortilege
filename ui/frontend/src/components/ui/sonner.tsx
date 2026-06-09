import { Toaster as Sonner, type ToasterProps } from 'sonner';

function Toaster({ ...props }: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      className="toaster group"
      position="bottom-center"
      toastOptions={{
        style: {
          background: 'var(--surface-2)',
          border: '1px solid var(--border)',
          color: 'var(--text)',
          fontSize: '12.5px',
          borderRadius: 'var(--radius)',
        },
      }}
      {...props}
    />
  );
}

export { Toaster };

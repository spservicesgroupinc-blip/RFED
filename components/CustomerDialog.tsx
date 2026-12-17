import { useEffect, useRef } from 'react';
import type { CustomerProfile } from '../types';

interface Props {
  customer?: CustomerProfile;
  onSave: (customer: CustomerProfile) => void;
  onClose: () => void;
}

export function CustomerDialog({ customer, onSave, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  return (
    <dialog ref={dialog} className="workspace-menu customer-editor" aria-labelledby="customer-title" onCancel={onClose}>
      <form onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const field = (name: string) => String(data.get(name) ?? '').trim();
        onSave({
          id: crypto.randomUUID(), city: '', state: '', zip: '', notes: '', status: 'Active',
          ...customer,
          name: field('name'), address: field('address'), phone: field('phone'), email: field('email'),
        });
        onClose();
      }}>
        <h2 id="customer-title">{customer ? 'Edit customer' : 'Add customer'}</h2>
        <label>Full name<input autoFocus required pattern=".*\S.*" name="name" autoComplete="name" defaultValue={customer?.name} /></label>
        <label>Address<input name="address" autoComplete="street-address" defaultValue={customer?.address} /></label>
        <label>Phone<input type="tel" name="phone" autoComplete="tel" defaultValue={customer?.phone} /></label>
        <label>Email<input type="email" name="email" autoComplete="email" defaultValue={customer?.email} /></label>
        <div className="flex gap-4">
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary flex-1">Save customer</button>
        </div>
      </form>
    </dialog>
  );
}

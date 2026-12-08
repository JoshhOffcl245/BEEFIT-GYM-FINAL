import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './auth.jsx';

// Member shopping cart, kept per member in localStorage until checkout
const CartContext = createContext(null);
export const MAX_QTY = 12;

export function CartProvider({ children }) {
  const { user, isMember } = useAuth();
  const key = isMember ? `beefit_cart_${user.id}` : null;
  const [items, setItems] = useState([]);
  const [loadedKey, setLoadedKey] = useState(null);

  useEffect(() => {
    setItems(key ? JSON.parse(localStorage.getItem(key) || '[]') : []);
    setLoadedKey(key);
  }, [key]);

  // Save only once this key's cart has been loaded, so the empty first render never overwrites it
  useEffect(() => {
    if (key && loadedKey === key) localStorage.setItem(key, JSON.stringify(items));
  }, [key, loadedKey, items]);

  const value = useMemo(() => ({
    items,
    count: items.reduce((n, i) => n + i.quantity, 0),
    total: items.reduce((n, i) => n + i.quantity * i.price, 0),
    add(program) {
      setItems((list) => {
        const found = list.find((i) => i.program_id === program.program_id);
        if (found) {
          return list.map((i) => (i === found ? { ...i, quantity: Math.min(MAX_QTY, i.quantity + 1) } : i));
        }
        const { program_id, program_name, price, duration_weeks } = program;
        return [...list, { program_id, program_name, price, duration_weeks, quantity: 1 }];
      });
    },
    setQuantity(programId, quantity) {
      const q = Math.max(1, Math.min(MAX_QTY, Number(quantity) || 1));
      setItems((list) => list.map((i) => (i.program_id === programId ? { ...i, quantity: q } : i)));
    },
    remove(programId) {
      setItems((list) => list.filter((i) => i.program_id !== programId));
    },
    clear() {
      setItems([]);
    },
  }), [items]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export const useCart = () => useContext(CartContext);

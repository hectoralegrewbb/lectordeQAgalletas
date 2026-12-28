// Lista de productos editable, guardada en el dispositivo.
const storageKey = 'lectorQa.products';
const defaultProducts = ['galletitas', 'magdalenas', 'masitas'];

export function toSlug(text) {
  return text.trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function getProducts() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    return Array.isArray(saved) && saved.length ? saved : [...defaultProducts];
  } catch {
    return [...defaultProducts];
  }
}

export function addProduct(name) {
  const slug = toSlug(name);
  const products = getProducts();
  if (!slug || products.includes(slug)) return null;
  products.push(slug);
  localStorage.setItem(storageKey, JSON.stringify(products));
  return slug;
}

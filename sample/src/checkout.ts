type Item = { price: number; quantity: number };

export function checkout(items: Item[], coupon = 0) {
  const subtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  const discount = Math.min(coupon, subtotal);

  const shipping = subtotal >= 50 ? 0 : 5;

  return subtotal - discount + shipping;
}

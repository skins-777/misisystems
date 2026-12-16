type Item = { price: number; quantity: number };

export function checkout(items: Item[], coupon = 0) {
  const subtotal = items.reduce(
    (sum, item) => sum + item.price,
    0
  );

  const discount = coupon;

  const shipping = 5;

  return subtotal - discount + shipping;
}

import React, { createContext, useContext, useState, useEffect } from 'react';
import { safeLocalStorage, safeGetJSON, safeSetJSON } from '../utils/storage';
import { calculateDeliveryCharge, calculateTotalWeightGrams } from '../utils/delivery';

const CartContext = createContext();

export const CartProvider = ({ children }) => {
  const [cartItems, setCartItems] = useState(() => {
    const saved = safeGetJSON('local', 'Nathan_cart', []);
    return Array.isArray(saved) ? saved : [];
  });

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);
  const [cartBadgePulse, setCartBadgePulse] = useState(false);

  useEffect(() => {
    safeSetJSON('local', 'Nathan_cart', cartItems);
  }, [cartItems]);

  const showToast = (message, type = 'success') => {
    setToastMessage({ message, type, id: Date.now() });
    setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  const triggerBadgeAnimation = () => {
    setCartBadgePulse(true);
    setTimeout(() => setCartBadgePulse(false), 800);
  };

  const addToCart = (product, selectedWeight, quantity = 1, openDrawer = true) => {
    const defaultWeight = product.selectedWeight || product.variants?.[0]?.weight || '250g';
    const targetWeight = selectedWeight || defaultWeight;

    const variant =
      product.variants?.find((v) => v.weight === targetWeight) ||
      product.variants?.[0] || {
        weight: targetWeight,
        price: Number(product.price) || 399,
        mrp: Number(product.mrp) || 450,
      };

    const effectiveWeight = variant.weight || targetWeight;
    const itemKey = `${product._id || product.slug}-${effectiveWeight}`;

    setCartItems((prevItems) => {
      const existingIndex = prevItems.findIndex((item) => item.itemKey === itemKey);
      if (existingIndex > -1) {
        const updated = [...prevItems];
        updated[existingIndex].quantity += quantity;
        return updated;
      } else {
        const variantImage = variant.image || variant.imageUrl;
        const primaryImage =
          variantImage ||
          (Array.isArray(product.images) && product.images.length > 0
            ? (typeof product.images[0] === 'object' && product.images[0]?.url ? product.images[0].url : product.images[0])
            : product.image) || '/images/250g front.png';

        return [
          ...prevItems,
          {
            itemKey,
            productId: product._id || product.slug,
            title: product.title,
            weight: effectiveWeight,
            price: Number(variant.price),
            mrp: Number(variant.mrp || variant.price),
            quantity: quantity,
            image: primaryImage,
            slug: product.slug,
          },
        ];
      }
    });

    triggerBadgeAnimation();
    showToast(`Added "${product.title} (${effectiveWeight})" to your cart! ☕`);

    if (openDrawer) {
      setIsCartOpen(true);
    }
  };

  const updateQuantity = (itemKey, newQuantity) => {
    if (newQuantity <= 0) {
      removeFromCart(itemKey);
      return;
    }
    setCartItems((prev) =>
      prev.map((item) => (item.itemKey === itemKey ? { ...item, quantity: newQuantity } : item))
    );
  };

  const removeFromCart = (itemKey) => {
    setCartItems((prev) => prev.filter((item) => item.itemKey !== itemKey));
    showToast('Item removed from cart', 'info');
  };

  const clearCart = () => {
    setCartItems([]);
    safeLocalStorage.removeItem('Nathan_cart');
  };

  const totalItemsCount = cartItems.reduce((acc, item) => acc + item.quantity, 0);
  const subtotal = cartItems.reduce((acc, item) => acc + item.price * item.quantity, 0);
  const totalWeightGrams = calculateTotalWeightGrams(cartItems);
  const shippingFee = calculateDeliveryCharge(cartItems);
  const grandTotal = subtotal + shippingFee;

  return (
    <CartContext.Provider
      value={{
        cartItems,
        isCartOpen,
        setIsCartOpen,
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
        totalItemsCount,
        subtotal,
        totalWeightGrams,
        shippingFee,
        grandTotal,
        toastMessage,
        setToastMessage,
        showToast,
        cartBadgePulse,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used within a CartProvider');
  return context;
};

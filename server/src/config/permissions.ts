export const PERMISSIONS = [
  'products:read',
  'products:write',
  'products:delete',
  'catalog:write', // categories, brands, colors, sizes
  'inventory:read',
  'inventory:write',
  'orders:read',
  'orders:write',
  'customers:read',
  'customers:write',
  'reports:read',
  'settings:write', // store settings, banners, coupons, navigation
  'users:manage',
  'audit:read',
] as const;

export const ROLE_DEFINITIONS: Record<string, { label: string; permissions: readonly string[] }> = {
  SUPER_ADMIN: { label: 'Super Admin', permissions: PERMISSIONS },
  ADMIN: { label: 'Admin', permissions: PERMISSIONS.filter((p) => p !== 'users:manage') },
  ORDER_MANAGER: {
    label: 'Order Manager',
    permissions: ['orders:read', 'orders:write', 'customers:read', 'products:read', 'inventory:read', 'reports:read'],
  },
  INVENTORY_MANAGER: {
    label: 'Inventory Manager',
    permissions: ['products:read', 'products:write', 'inventory:read', 'inventory:write', 'reports:read'],
  },
  CUSTOMER: { label: 'Customer', permissions: [] },
};

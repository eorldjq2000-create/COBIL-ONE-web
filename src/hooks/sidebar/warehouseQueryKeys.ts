export const warehouseQueryKeys = {
  all: ['warehouse'] as const,
  lists: () => [...warehouseQueryKeys.all, 'list'] as const,
  list: (company_code: string) => [...warehouseQueryKeys.lists(), company_code] as const,
};

export const SERVICE_CATEGORIES = [
  'Cleaning & Housekeeping',
  'Maintenance & Repairs',
  'Electrical',
  'Plumbing',
  'HVAC / Air Conditioning',
  'Fire Safety',
  'Health & Safety',
  'Pest Control',
  'Waste Management',
  'Security',
  'Lift Maintenance',
  'Building Fabric',
  'Painting & Decorating',
  'Landscaping',
  'IT & Technology',
  'Laundry & Linen',
  'Other',
] as const

export function serviceCategorySelection(value: string) {
  return !value || SERVICE_CATEGORIES.some((category) => category === value) ? value : 'Custom'
}

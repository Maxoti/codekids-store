/** "KSh 999" / "KSh 2,997". Used in emails; the storefront has its own formatKes. */
export function formatKes(amount: number): string {
  return `KSh ${amount.toLocaleString('en-KE')}`;
}

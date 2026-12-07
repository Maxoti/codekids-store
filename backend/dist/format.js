"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.formatKes = formatKes;
/** "KSh 999" / "KSh 2,997". Used in emails; the storefront has its own formatKes. */
function formatKes(amount) {
    return `KSh ${amount.toLocaleString('en-KE')}`;
}

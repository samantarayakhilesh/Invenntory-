# Shelfmark Security Specification

## 1. Data Invariants
1. Each authenticated, email-verified user owns exactly one store document at `/stores/{storeId}` where `storeId == request.auth.uid` and `ownerId == request.auth.uid`.
2. Every subcollection document (`products`, `movements`, `alerts`) must carry `ownerId == storeId == request.auth.uid`, and verify parent store existence (`exists(/databases/$(database)/documents/stores/$(storeId))`) during writes.
3. All document IDs (`storeId`, `productId`, `movementId`, `alertId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
4. `movements` documents are strictly append-only (no client `update` or `delete`).
5. `createdAt` and `updatedAt` timestamps must strictly equal `request.time`; `createdAt` and `ownerId` are immutable after creation.
6. Numeric quantities, thresholds, costs, and prices must be bounded numbers within safe operational limits (`0 <= qty <= 1000000`, `0 <= price <= 100000`).
7. All strings must enforce `size()` bounds and enum allowlists matching `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Payloads (All Must Return `PERMISSION_DENIED`)
1. **Cross-Store Read**: User A reads `/stores/userB/products/p1`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` creates a product.
3. **Owner Spoofing**: User A creates `/stores/userA/products/p1` with `ownerId: "userB"`.
4. **Shadow Field Injection**: Create product with extra field `{ "isAdmin": true }`.
5. **Negative Quantity**: Create or update product with `quantity: -5`.
6. **Oversized ID Poisoning**: Create product at `/stores/userA/products/<150-char-id>`.
7. **Invalid Category Enum**: Create product with `category: "Weapons"`.
8. **Fake Client Timestamp**: Create product with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
9. **Immutable Owner Mutation**: Update product changing `ownerId` or `createdAt`.
10. **Movement Ledger Tampering**: Update or delete an existing `/stores/userA/movements/m1` record.
11. **Malformed Barcode**: Create product with `barcode: "<script>alert(1)</script>"`.
12. **Blanket List Scraping**: User A lists `/stores/userB/products` or `/stores/userB/alerts`.

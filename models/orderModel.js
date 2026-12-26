const crypto = require('crypto');
const { readDb, writeDb } = require('./database');

function yymmdd() {
  const d = new Date();
  return `${String(d.getFullYear()).slice(-2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

const OrderModel = {
  createOrder(input) {
    const state = readDb();
    state.seq.orders += 1;
    const order = {
      id: state.seq.orders,
      code: `NA${yymmdd()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      userId: Number(input.userId),
      supplierOrderId: String(input.supplierOrderId || ''),
      productId: String(input.productId),
      productName: String(input.productName),
      provider: String(input.provider || ''),
      categoryTypeId: Number(input.categoryTypeId || 1),
      quantity: Number(input.quantity || 1),
      days: Number(input.days || 1),
      unitPrice: Number(input.unitPrice || 0),
      totalPrice: Number(input.totalPrice || 0),
      status: String(input.status || 'SUCCESS'),
      createdAt: new Date().toISOString(),
    };
    state.orders.push(order);
    writeDb(state);
    return order;
  },
  listOrdersByUser(userId, limit = 50) {
    const state = readDb();
    return state.orders
      .filter((o) => o.userId === Number(userId))
      .sort((a, b) => b.id - a.id)
      .slice(0, limit);
  },
  listAllOrders(limit = 100) {
    const state = readDb();
    const byId = new Map(state.users.map((u) => [u.id, u]));
    return state.orders
      .slice()
      .sort((a, b) => b.id - a.id)
      .slice(0, limit)
      .map((o) => {
        const u = byId.get(o.userId);
        return { ...o, username: u?.username || '', email: u?.email || '' };
      });
  },
  linkOwnedProxies(userId, orderCode, supplierOrderId, supplierProxyIds) {
    if (!Array.isArray(supplierProxyIds) || !supplierProxyIds.length) return;
    const state = readDb();
    const now = new Date().toISOString();
    for (const pid of supplierProxyIds) {
      const exists = state.ownedProxies.some((x) => x.userId === Number(userId) && x.supplierProxyId === Number(pid));
      if (!exists) {
        state.ownedProxies.push({
          userId: Number(userId),
          orderCode,
          supplierOrderId: String(supplierOrderId || ''),
          supplierProxyId: Number(pid),
          createdAt: now,
        });
      }
    }
    writeDb(state);
  },
  getOwnedProxyIds(userId) {
    const state = readDb();
    return new Set(state.ownedProxies.filter((x) => x.userId === Number(userId)).map((x) => Number(x.supplierProxyId)));
  },
  createDeposit(input) {
    const state = readDb();
    state.seq.deposits += 1;
    const now = new Date().toISOString();
    const dep = {
      id: state.seq.deposits,
      code: input.code,
      userId: Number(input.userId),
      amount: Number(input.amount),
      bankCode: input.bankCode || '',
      bankName: input.bankName || '',
      accountNumber: input.accountNumber || '',
      accountName: input.accountName || '',
      description: input.description || '',
      qrCode: input.qrCode || '',
      status: 'PENDING',
      createdAt: now,
      updatedAt: now,
    };
    state.deposits.push(dep);
    writeDb(state);
    return dep;
  },
  listDepositsByUser(userId, limit = 30) {
    const state = readDb();
    return state.deposits
      .filter((d) => d.userId === Number(userId))
      .sort((a, b) => b.id - a.id)
      .slice(0, limit);
  },
  listAllDeposits(limit = 100) {
    const state = readDb();
    const byId = new Map(state.users.map((u) => [u.id, u]));
    return state.deposits
      .slice()
      .sort((a, b) => b.id - a.id)
      .slice(0, limit)
      .map((d) => {
        const u = byId.get(d.userId);
        return { ...d, username: u?.username || '', email: u?.email || '' };
      });
  },
  updateDepositStatus(depositId, newStatus) {
    const state = readDb();
    const dep = state.deposits.find((d) => d.id === Number(depositId));
    if (!dep) return null;
    if (dep.status !== 'PENDING') {
      return { alreadyProcessed: true, deposit: dep };
    }
    dep.status = newStatus;
    dep.updatedAt = new Date().toISOString();
    writeDb(state);
    return { alreadyProcessed: false, deposit: dep };
  },
  getStats() {
    const state = readDb();
    return {
      totalUsers: state.users.length,
      totalOrders: state.orders.length,
      totalRevenue: state.orders.reduce((sum, o) => sum + (Number(o.totalPrice) || 0), 0),
      pendingDeposits: state.deposits.filter((d) => d.status === 'PENDING').length,
    };
  },
};

module.exports = { OrderModel };

const crypto = require('crypto');
const { Config } = require('../config/env');
const { HomeProxyModel } = require('../models/homeproxyModel');
const { OrderModel } = require('../models/orderModel');

function yymmdd() {
  const d = new Date();
  return `${String(d.getFullYear()).slice(-2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

const WalletController = {
  async listDeposits(ctx) {
    if (!ctx.user) return { status: 401, data: { message: 'Vui lòng đăng nhập để xem lịch sử nạp tiền.' } };
    const items = OrderModel.listDepositsByUser(ctx.user.id);
    return { status: 200, data: { data: items, total: items.length } };
  },

  async createDeposit(ctx) {
    if (!ctx.user) return { status: 401, data: { message: 'Vui lòng đăng nhập để nạp tiền.' } };
    const amount = Math.round(Number(ctx.body?.amount) || 0);
    if (amount < 10000) return { status: 422, data: { message: 'Số tiền nạp tối thiểu là 10,000 VNĐ.' } };

    const code = `NAP${yymmdd()}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const desc = `NAPROXY ${ctx.user.username.toUpperCase()} ${code}`;

    if (Config.BANK_CODE && Config.BANK_ACCOUNT) {
      const bankCode = Config.BANK_CODE;
      const bankName = Config.BANK_NAME || bankCode;
      const accountNumber = Config.BANK_ACCOUNT;
      const accountName = Config.BANK_OWNER || 'N/A PROXY';
      const qrCode = `https://img.vietqr.io/image/${encodeURIComponent(bankCode)}-${encodeURIComponent(accountNumber)}-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(desc)}&accountName=${encodeURIComponent(accountName)}`;
      const deposit = OrderModel.createDeposit({
        userId: ctx.user.id,
        amount,
        code,
        bankCode,
        bankName,
        accountNumber,
        accountName,
        description: desc,
        qrCode,
      });
      return { status: 200, data: deposit };
    }

    const { status, data } = await HomeProxyModel.createSupplierDeposit(amount);
    if (status !== 200 && status !== 201) {
      return { status, data: { message: data?.message || 'Không thể tạo giao dịch nạp tiền.' } };
    }

    const txCode = String(data?.code || code);
    const bankCode = String(data?.bankCode || '');
    const bankName = String(data?.bankName || bankCode);
    const accountNumber = String(data?.accountNumber || '');
    const accountName = String(data?.accountName || '');
    const txDesc = String(data?.description || desc);
    let qrCode = String(data?.qrCode || '');
    if (!qrCode.startsWith('http') && !qrCode.startsWith('data:image') && bankCode && accountNumber) {
      qrCode = `https://img.vietqr.io/image/${encodeURIComponent(bankCode)}-${encodeURIComponent(accountNumber)}-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(txDesc)}&accountName=${encodeURIComponent(accountName)}`;
    }

    const deposit = OrderModel.createDeposit({
      userId: ctx.user.id,
      amount,
      code: txCode,
      bankCode,
      bankName,
      accountNumber,
      accountName,
      description: txDesc,
      qrCode,
    });
    return { status: 200, data: deposit };
  },
};

module.exports = { WalletController };

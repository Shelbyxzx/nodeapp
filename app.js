const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static('public'));

// 1. 数据库连接
const mongoURI = 'mongodb://admin:Xzhxxzhx1@ac-03ob6im-shard-00-00.j3limya.mongodb.net:27017,ac-03ob6im-shard-00-01.j3limya.mongodb.net:27017,ac-03ob6im-shard-00-02.j3limya.mongodb.net:27017/?ssl=true&replicaSet=atlas-no93x0-shard-0&authSource=admin&appName=Cluster0';
mongoose.connect(mongoURI).then(() => console.log('✅ 数据库连接成功'));

// 2. 用户模型：增加配对相关状态
const userSchema = new mongoose.Schema({
  phone: { type: String, unique: true, required: true },
  password: { type: String, required: true },
  name: { type: String, required: true },
  role: { type: String, enum: ['girl', 'boy'], required: true },
  coupleCode: { type: String, default: null }, // 配对后生成的唯一ID
  matchStatus: { type: String, enum: ['none', 'pending', 'matched'], default: 'none' },
  requestFrom: { type: String, default: null }, // 谁向我发送了请求
  partnerPhone: { type: String, default: null } // 最终配对的伴侣
});
const User = mongoose.model('User', userSchema);

const recordSchema = new mongoose.Schema({
  userPhone: String, // 记录是谁发的（为了单机看）
  coupleCode: String, // 如果有配对，记录在情侣空间
  startDate: String,
  endDate: String,
  flow: String,
  painLevel: String,
  mood: String,
  note: String,
  aiAdvice: { type: String, default: "这里将展示 AI 建议，AI 还未接入" },
  createdAt: { type: Date, default: Date.now }
});
const Record = mongoose.model('Record', recordSchema);

// ==========================================
// 3. 核心业务接口
// ==========================================

// 注册：不再需要邀请码
app.post('/api/register', async (req, res) => {
  try {
    const { phone, password, name, role } = req.body;
    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = new User({ phone, password: hashedPassword, name, role });
    await newUser.save();
    res.json({ success: true, message: "注册成功" });
  } catch (err) { res.status(500).json({ success: false, message: "注册失败，手机号已存在" }); }
});

// 登录：获取用户完整状态
app.post('/api/login', async (req, res) => {
  const { phone, password } = req.body;
  const user = await User.findOne({ phone });
  if (!user) return res.status(401).json({ success: false, message: "用户不存在" });
  const isMatch = await bcrypt.compare(password, user.password);
  if (isMatch) {
    res.json({ success: true, data: user });
  } else { res.status(401).json({ success: false, message: "密码错误" }); }
});

// 发送配对请求
app.post('/api/match/request', async (req, res) => {
  const { myPhone, targetPhone } = req.body;
  const targetUser = await User.findOne({ phone: targetPhone });
  if (!targetUser) return res.status(404).json({ message: "目标用户不存在" });
  if (targetUser.matchStatus !== 'none') return res.status(400).json({ message: "对方已有伴侣或有待处理请求" });

  await User.findOneAndUpdate({ phone: targetPhone }, { 
    matchStatus: 'pending', 
    requestFrom: myPhone 
  });
  res.json({ success: true, message: "请求已发送，等待对方确认" });
});

// 接受配对请求
app.post('/api/match/accept', async (req, res) => {
  const { myPhone } = req.body;
  const me = await User.findOne({ phone: myPhone });
  const requesterPhone = me.requestFrom;

  // 生成唯一的情侣空间 ID
  const newCoupleCode = Math.random().toString(36).substring(2, 10).toUpperCase();

  // 更新双方状态
  await User.findOneAndUpdate({ phone: myPhone }, { 
    matchStatus: 'matched', coupleCode: newCoupleCode, partnerPhone: requesterPhone, requestFrom: null 
  });
  await User.findOneAndUpdate({ phone: requesterPhone }, { 
    matchStatus: 'matched', coupleCode: newCoupleCode, partnerPhone: myPhone 
  });

  res.json({ success: true, message: "配对成功！爱意已互通" });
});

// 上传数据
app.post('/api/records', async (req, res) => {
  const { phone, startDate, endDate, flow, painLevel, mood, note } = req.body;
  const user = await User.findOne({ phone });
  if (!user || user.role !== 'girl') return res.status(403).json({ message: "无权限" });

  const record = new Record({ 
    userPhone: phone,
    coupleCode: user.coupleCode, // 如果没配对，这里是 null
    startDate, endDate, flow, painLevel, mood, note 
  });
  await record.save();
  res.json({ success: true, message: "记录已保存" });
});

// 查询数据（关键逻辑）
app.get('/api/records', async (req, res) => {
  const { phone } = req.query;
  const user = await User.findOne({ phone });
  if (!user) return res.status(403).json({ message: "未授权" });

  let query = {};
  if (user.matchStatus === 'matched') {
    // 已配对：查属于这个情侣空间的所有记录
    query = { coupleCode: user.coupleCode };
  } else {
    // 未配对：只查自己手机号发出的记录
    query = { userPhone: phone };
  }

  const data = await Record.find(query).sort({ createdAt: -1 });
  res.json({ success: true, role: user.role, matchStatus: user.matchStatus, requestFrom: user.requestFrom, data });
});

app.listen(port, () => console.log(`🚀 后端在3000运行`));
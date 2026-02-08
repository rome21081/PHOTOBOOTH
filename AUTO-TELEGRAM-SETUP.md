# 🚀 Automatic Telegram QR Code Setup

## ⚡ Quick Setup (3 Steps - 5 Minutes)

Your photobooth now **automatically uploads to Telegram and generates QR codes**. You just need to configure it once!

---

## Step 1: Create Your Telegram Bot (2 minutes)

1. **Open Telegram** on your phone or computer
2. **Search for:** `@BotFather`
3. **Send:** `/newbot`
4. **Name your bot:** "My Photobooth Bot"
5. **Username:** "MyPhotoBoothBot" (must end with "bot")
6. **Copy the token** (looks like: `123456789:ABCdefGHIjklMNOpqrsTUVwxyz`)

📝 **Save this token!**

---

## Step 2: Get Your Chat ID (1 minute)

1. **In Telegram, search for:** `@userinfobot`
2. **Send any message**
3. **Copy your Chat ID** (number like: `123456789`)

📝 **Save this Chat ID!**

---

## Step 3: Configure the Photobooth (2 minutes)

### **Open photobooth.js in a text editor:**

**Windows:** Right-click → Open with → Notepad
**Mac:** Right-click → Open With → TextEdit
**Linux:** Right-click → Open With → Text Editor

### **Find this section at the top of the file:**

```javascript
const TELEGRAM_CONFIG = {
    // Your bot token from @BotFather
    BOT_TOKEN: "YOUR_BOT_TOKEN_HERE",
    
    // Your chat ID from @userinfobot
    CHAT_ID: "YOUR_CHAT_ID_HERE",
    
    // Your bot username WITHOUT @
    BOT_USERNAME: "YOUR_BOT_USERNAME_HERE",
    
    // Set to true to enable automatic upload
    AUTO_UPLOAD_ENABLED: true
};
```

### **Replace the placeholders:**

```javascript
const TELEGRAM_CONFIG = {
    BOT_TOKEN: "123456789:ABCdefGHIjklMNOpqrsTUVwxyz",    // ← Paste your token
    CHAT_ID: "123456789",                                  // ← Paste your chat ID
    BOT_USERNAME: "MyPhotoBoothBot",                       // ← Your bot username
    AUTO_UPLOAD_ENABLED: true                              // ← Keep this as true
};
```

### **Save the file!**

---

## ✅ That's It! You're Done!

### **How It Works Now:**

1. ✅ User completes photobooth (Steps 1-4)
2. ✅ Reaches Step 5 (Export)
3. ✅ **Photo automatically uploads to Telegram**
4. ✅ **QR code appears automatically**
5. ✅ User scans QR → Opens Telegram → Sees photo!

### **No buttons to click!** 
### **No forms to fill!**
### **Just automatic QR codes!** 🎉

---

## 🤖 Don't Forget the Bot!

Your bot needs to be running to handle QR code scans:

```bash
cd bot
pip install -r requirements.txt
python telegram_bot.py
```

Keep this running in the background!

---

## 🎯 Testing Your Setup

1. **Open photobooth.html** in a browser
2. **Complete Steps 1-4** (camera, layout, capture, edit)
3. **Go to Step 5**
4. **Wait 2-3 seconds** - QR code appears automatically!
5. **Scan with your phone** → Opens Telegram → Photo appears!

---

## 🔧 Configuration Options

### **Disable Auto-Upload (if needed):**

```javascript
const TELEGRAM_CONFIG = {
    // ... your credentials ...
    AUTO_UPLOAD_ENABLED: false  // ← Set to false to disable
};
```

When disabled, only download buttons will appear (no Telegram upload).

### **Multiple Chat Support:**

Want to send to different chats? Just change the `CHAT_ID`:

```javascript
// For personal chat
CHAT_ID: "123456789"

// For group chat (negative number)
CHAT_ID: "-987654321"
```

---

## 🐛 Troubleshooting

### **QR code doesn't appear:**

**Problem:** Configuration not set up correctly

**Solution:**
1. Open `photobooth.js`
2. Check the `TELEGRAM_CONFIG` section
3. Make sure you replaced ALL placeholder values
4. Save the file
5. Refresh the browser (Ctrl+F5 or Cmd+Shift+R)

---

### **Upload fails:**

**Common causes:**

❌ **"Invalid Bot Token"**
→ Copy exact token from @BotFather (including colon `:`)

❌ **"Chat not found"**
→ Start a chat with your bot first (send `/start`)

❌ **"Network error"**
→ Check internet connection

---

### **Bot doesn't respond when QR is scanned:**

**Problem:** Bot script not running

**Solution:**
```bash
cd bot
python telegram_bot.py
```

Keep this terminal window open!

---

## 📊 How The Automatic Upload Works

```
┌────────────────────────────────────────────┐
│  User reaches Step 5 (Export)              │
│              ↓                             │
│  JavaScript checks TELEGRAM_CONFIG         │
│              ↓                             │
│  Valid credentials? → YES                  │
│              ↓                             │
│  AUTO_UPLOAD_ENABLED = true?              │
│              ↓                             │
│  Automatically uploads to Telegram         │
│              ↓                             │
│  Receives file_id from Telegram            │
│              ↓                             │
│  Generates QR code automatically           │
│              ↓                             │
│  Displays QR on page                       │
│              ↓                             │
│  User scans → Opens Telegram → Photo!     │
└────────────────────────────────────────────┘
```

---

## 💡 Pro Tips

### **For Events:**

1. Configure once before the event
2. Deploy bot to Railway/Heroku for 24/7 uptime
3. Leave photobooth running
4. Each session gets automatic QR code!

### **For Best Results:**

- Keep bot running in background
- Test before your event
- Have backup internet connection
- Print QR codes for guests (optional)

### **For Privacy:**

- Use a private chat ID for personal photos
- Use group chat ID for event photos
- Change `CHAT_ID` to switch destinations

---

## 🎉 Success Indicators

**When everything is working:**

✅ QR code appears within 2-3 seconds on Step 5
✅ Success message shows: "✅ Photo Uploaded Successfully!"
✅ QR code is scannable
✅ Scanning opens Telegram automatically
✅ Photo appears in Telegram chat

---

## 📝 Quick Reference

**Files to edit:**
- `photobooth.js` (once, before first use)

**Credentials needed:**
- Bot Token (from @BotFather)
- Chat ID (from @userinfobot)
- Bot Username (from @BotFather)

**Scripts to run:**
- `python telegram_bot.py` (keep running)

**How long:**
- Setup: 5 minutes
- Per photo: Automatic (2-3 seconds)

---

## 🚀 Ready to Go!

1. ✅ Bot created
2. ✅ Credentials added to `photobooth.js`
3. ✅ Bot script running
4. ✅ Open photobooth.html
5. ✅ Take photos → QR codes appear automatically!

**No more manual configuration!**
**No more clicking buttons!**
**Just pure automated QR code magic!** ✨

---

**Questions?** Check `TELEGRAM-INTEGRATION.md` for detailed documentation.

#!/usr/bin/env python3
"""
Photobooth Telegram Bot
Full-featured bot: QR code photo delivery + photobooth session + GIF output

Dependencies:
    pip install python-telegram-bot==20.5 Pillow imageio

Usage:
    python telegram_bot.py
"""

import os
import logging
from telegram import Update, InputFile
from telegram.ext import Application, CommandHandler, ContextTypes, MessageHandler, filters
import imageio

# ---------------- Configuration ---------------- #
BOT_TOKEN = "8584775259:AAGUR9rbmgSC7zpa1h0UOu3iFN_KEWoRwNU"
TEMP_FOLDER = "temp_photos"
os.makedirs(TEMP_FOLDER, exist_ok=True)

# Optional: restrict access
ALLOWED_CHAT_IDS = []  # e.g., [12345678]

# Logging
logging.basicConfig(
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    level=logging.INFO
)
logger = logging.getLogger(__name__)

# ---------------- User session store ---------------- #
user_sessions = {}  # chat_id -> list of file paths

# ---------------- Command Handlers ---------------- #

async def start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Handle /start command: welcome message or QR file_id"""
    chat_id = update.effective_chat.id

    # Security check
    if ALLOWED_CHAT_IDS and chat_id not in ALLOWED_CHAT_IDS:
        await update.message.reply_text("❌ Unauthorized. This bot is restricted to specific users.")
        return

    args = context.args
    if args:
        # QR code mode: send photo by file_id
        file_id = args[0]
        try:
            await update.message.reply_photo(
                photo=file_id,
                caption="📸 Here's your photobooth memory!\n✨ Captured with Pastel Photobooth Studio"
            )
        except Exception as e:
            logger.error(f"Error sending photo: {e}")
            await update.message.reply_text("❌ Could not retrieve the photo. Try scanning QR code again.")
    else:
        # Welcome message
        welcome_text = (
            "👋 Welcome to Photobooth Bot!\n\n"
            "Use /help to see all commands.\n"
            "Take photos, generate GIFs, and share your memories!"
        )
        await update.message.reply_text(welcome_text)


async def help_command(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Show all bot commands"""
    help_text = (
        "📚 **Photobooth Bot Help**\n\n"
        "**Commands:**\n"
        "start - Welcome message or send photo from QR code\n"
        "help - Show this help message\n"
        "about - About this bot\n"
        "takephoto - Add a photo to your session\n"
        "preview - Preview last photo\n"
        "deleteimage - Delete last photo\n"
        "animate - Generate GIF from all photos\n"
        "reset - Clear all session photos\n"
        "templates - Show available templates\n"
    )
    await update.message.reply_text(help_text, parse_mode="Markdown")


async def about_command(update: Update, context: ContextTypes.DEFAULT_TYPE):
    about_text = (
        "🎨 **Pastel Photobooth Studio Bot**\n\n"
        "A professional photobooth experience powered by Telegram.\n\n"
        "**Features:**\n"
        "• Instant photo delivery via QR codes\n"
        "• Take multiple photos and generate GIFs\n"
        "• Preview, delete, and reset session\n"
        "• High-quality image retention\n\n"
        "Built with ❤️ using Python"
    )
    await update.message.reply_text(about_text, parse_mode="Markdown")


async def takephoto(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Handle user sending a photo"""
    chat_id = update.effective_chat.id
    if not update.message.photo:
        await update.message.reply_text("❌ Please send a photo to add.")
        return

    photo_file = await update.message.photo[-1].get_file()
    user_folder = os.path.join(TEMP_FOLDER, str(chat_id))
    os.makedirs(user_folder, exist_ok=True)

    file_path = os.path.join(user_folder, f"{len(os.listdir(user_folder))+1}.jpg")
    await photo_file.download_to_drive(file_path)

    user_sessions.setdefault(chat_id, []).append(file_path)
    await update.message.reply_text(f"✅ Photo added! You now have {len(user_sessions[chat_id])} photo(s).")


async def preview(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Preview last photo"""
    chat_id = update.effective_chat.id
    photos = user_sessions.get(chat_id, [])
    if not photos:
        await update.message.reply_text("❌ No photos to preview. Use /takephoto first.")
        return

    await update.message.reply_photo(photo=open(photos[-1], "rb"))


async def deleteimage(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Delete last photo"""
    chat_id = update.effective_chat.id
    photos = user_sessions.get(chat_id, [])
    if not photos:
        await update.message.reply_text("❌ No photos to delete.")
        return

    deleted_photo = photos.pop()
    os.remove(deleted_photo)
    await update.message.reply_text(f"🗑️ Last photo deleted. {len(photos)} photo(s) remaining.")


async def animate(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Generate GIF from all photos"""
    chat_id = update.effective_chat.id
    photos = user_sessions.get(chat_id, [])
    if not photos:
        await update.message.reply_text("❌ No photos found. Use /takephoto first.")
        return

    gif_path = os.path.join(TEMP_FOLDER, f"{chat_id}_photobooth.gif")
    images = [imageio.imread(photo) for photo in photos]
    imageio.mimsave(gif_path, images, duration=0.8)

    await update.message.reply_text("🎬 GIF created!")
    await update.message.reply_document(InputFile(gif_path))


async def reset(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Clear user session"""
    chat_id = update.effective_chat.id
    user_folder = os.path.join(TEMP_FOLDER, str(chat_id))

    if os.path.exists(user_folder):
        for f in os.listdir(user_folder):
            os.remove(os.path.join(user_folder, f))
        os.rmdir(user_folder)

    user_sessions[chat_id] = []
    await update.message.reply_text("♻️ Session reset. You can start taking new photos.")


async def templates(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """Show template options"""
    await update.message.reply_text(
        "Available templates:\n"
        "1. 4-strip\n"
        "2. Vertical\n"
        "3. 2x2\n"
        "4. 1 main + 3 vertical"
    )


async def error_handler(update: Update, context: ContextTypes.DEFAULT_TYPE):
    logger.error(f"Exception while handling an update: {context.error}")
    if update and update.effective_message:
        await update.effective_message.reply_text(
            "❌ An error occurred. Please try again or contact support."
        )


# ---------------- Main Bot ---------------- #
def main():
    application = Application.builder().token(BOT_TOKEN).build()

    # Register handlers
    application.add_handler(CommandHandler("start", start))
    application.add_handler(CommandHandler("help", help_command))
    application.add_handler(CommandHandler("about", about_command))
    application.add_handler(CommandHandler("preview", preview))
    application.add_handler(CommandHandler("deleteimage", deleteimage))
    application.add_handler(CommandHandler("animate", animate))
    application.add_handler(CommandHandler("reset", reset))
    application.add_handler(CommandHandler("templates", templates))

    # Photo message handler
    application.add_handler(MessageHandler(filters.PHOTO, takephoto))

    # Error handler
    application.add_error_handler(error_handler)

    logger.info("🤖 Photobooth Bot is running...")
    application.run_polling(allowed_updates=Update.ALL_TYPES)


if __name__ == "__main__":
    main()

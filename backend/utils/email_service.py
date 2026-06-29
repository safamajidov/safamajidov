"""Email notification service using Resend"""
import os
import asyncio
import logging
import resend

logger = logging.getLogger(__name__)

async def send_email(recipient: str, subject: str, html_content: str):
    """Send email via Resend API (non-blocking)"""
    api_key = os.environ.get("RESEND_API_KEY", "")
    if not api_key or api_key == "re_placeholder_key":
        logger.info(f"[MOCK EMAIL] To: {recipient}, Subject: {subject}")
        return {"status": "mock", "message": "Email service not configured"}
    
    resend.api_key = api_key
    sender = os.environ.get("SENDER_EMAIL", "onboarding@resend.dev")
    
    params = {
        "from": sender,
        "to": [recipient],
        "subject": subject,
        "html": html_content
    }
    
    try:
        email = await asyncio.to_thread(resend.Emails.send, params)
        logger.info(f"Email sent to {recipient}: {email.get('id')}")
        return {"status": "success", "email_id": email.get("id")}
    except Exception as e:
        logger.error(f"Failed to send email: {e}")
        return {"status": "error", "error": str(e)}


def build_work_order_email(wo: dict) -> str:
    """Build HTML email for work order assignment"""
    return f"""
    <table style="font-family: Arial, sans-serif; max-width: 600px;">
      <tr><td style="background: #18181b; color: #facc15; padding: 16px;">
        <h2 style="margin: 0;">CMMS Work Order Notification</h2>
      </td></tr>
      <tr><td style="padding: 24px; background: #fafafa;">
        <p>A new work order has been assigned to you:</p>
        <table cellpadding="8" style="width: 100%; border-collapse: collapse;">
          <tr><td><b>Work Order:</b></td><td>{wo.get('work_order_no')}</td></tr>
          <tr><td><b>Title:</b></td><td>{wo.get('work_title')}</td></tr>
          <tr><td><b>Type:</b></td><td>{wo.get('maintenance_type')}</td></tr>
          <tr><td><b>Priority:</b></td><td>{wo.get('priority')}</td></tr>
          <tr><td><b>Asset:</b></td><td>{wo.get('asset_description')}</td></tr>
          <tr><td><b>Target Date:</b></td><td>{wo.get('target_date', '-')}</td></tr>
        </table>
      </td></tr>
    </table>
    """

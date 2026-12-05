import asyncio
import os
import shutil
import subprocess
import time
import urllib.request
from pathlib import Path

import edge_tts
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DEMO_DIR = Path(__file__).resolve().parent
FRAMES_DIR = DEMO_DIR / "frames"
AUDIO_DIR = DEMO_DIR / "audio"
SCREENSHOTS_DIR = ROOT / "screenshots"
OUTPUT_MP4 = DEMO_DIR / "geckopay_demo_1080p.mp4"
PORT = 18798
BASE_URL = f"http://127.0.0.1:{PORT}"

FONT_BOLD = "C:/Windows/Fonts/segoeuib.ttf"
FONT_REG = "C:/Windows/Fonts/segoeui.ttf"
FONT_MONO = "C:/Windows/Fonts/consola.ttf"


def get_font(path: str, size: int):
    if os.path.exists(path):
        return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def draw_intro_card(path: Path):
    w, h = 1920, 1080
    img = Image.new("RGB", (w, h), (243, 247, 244))
    d = ImageDraw.Draw(img)

    d.rounded_rectangle([90, 90, w - 90, h - 90], radius=32, fill=(255, 255, 255), outline=(134, 239, 172), width=3)
    d.rounded_rectangle([160, 165, 910, 225], radius=30, fill=(220, 252, 231), outline=(22, 163, 74), width=2)
    d.text((195, 179), "COINGECKO LONG TAIL HACKATHON — CONSUMER APPS", font=get_font(FONT_BOLD, 22), fill=(22, 101, 52))

    d.text((160, 275), "GeckoPay", font=get_font(FONT_BOLD, 104), fill=(15, 23, 42))
    d.text(
        (160, 404),
        "Pay Any Local Merchant in Any Solana Token",
        font=get_font(FONT_BOLD, 40),
        fill=(22, 163, 74),
    )
    d.text(
        (160, 460),
        "11 Live Fiat Currencies, Real-Time Pool Safety Guard, Scannable Solana Pay QR & Blinks",
        font=get_font(FONT_REG, 30),
        fill=(71, 85, 105),
    )

    pillars = [
        ("1. Local Currency Checkout", "Merchants price in VND, GBP, EUR, PHP, NGN & more via live CoinGecko FX; wallets settle USDC."),
        ("2. Instant Liquidity Guard", "Translates AMM pool depth & mint/freeze checks into simple Green, Amber, or Red guidance."),
        ("3. Zero-Math Wallet Pay", "Shows exact token cost plus real-time wallet balance affordability before you confirm."),
        ("4. POS Links + Solana Blinks", "One-click Merchant Point-of-Sale generates scannable QR codes & Solana Actions v2.2."),
    ]
    bx, by = 160, 560
    bw, bh = 760, 148
    for idx, (title, desc) in enumerate(pillars):
        col = idx % 2
        row = idx // 2
        x0 = bx + col * (bw + 40)
        y0 = by + row * (bh + 28)
        d.rounded_rectangle([x0, y0, x0 + bw, y0 + bh], radius=18, fill=(248, 250, 249), outline=(226, 232, 240), width=2)
        d.text((x0 + 28, y0 + 24), title, font=get_font(FONT_BOLD, 26), fill=(22, 101, 52))
        d.text((x0 + 28, y0 + 68), desc[:62], font=get_font(FONT_REG, 21), fill=(51, 65, 85))
        if len(desc) > 62:
            d.text((x0 + 28, y0 + 96), desc[62:], font=get_font(FONT_REG, 21), fill=(51, 65, 85))

    d.text(
        (160, 932),
        "Live App: https://briantrivo.github.io/geckopay-solana/   |   Powered by CoinGecko API",
        font=get_font(FONT_MONO, 22),
        fill=(100, 116, 139),
    )
    img.save(path)


def draw_outro_card(path: Path):
    w, h = 1920, 1080
    img = Image.new("RGB", (w, h), (243, 247, 244))
    d = ImageDraw.Draw(img)

    d.rounded_rectangle([90, 90, w - 90, h - 90], radius=32, fill=(255, 255, 255), outline=(22, 163, 74), width=3)
    d.rounded_rectangle([160, 160, 720, 220], radius=30, fill=(220, 252, 231), outline=(22, 163, 74), width=2)
    d.text((195, 174), "14/14 TESTS PASS · LIVE MAINNET VERIFIED", font=get_font(FONT_BOLD, 22), fill=(22, 101, 52))

    d.text((160, 260), "Everyday Payments Without Crypto Jargon", font=get_font(FONT_BOLD, 62), fill=(15, 23, 42))

    boxes = [
        ("CoinGecko FX & Onchain", "Real-time /simple/price across 11 fiats plus GeckoTerminal Solana pool reserve & DEX data."),
        ("Solana Pay + Actions", "Pure-JS scannable QR codes, Jupiter swap routing, reference checks & /actions.json Blinks."),
        ("14/14 Automated Tests", "Zero runtime npm dependencies; verified on live CoinGecko API and Solana Mainnet-Beta RPC."),
        ("Static + Server Modes", "Runs effortlessly on GitHub Pages directly via CORS or locally with `npm start`."),
    ]
    bx, by = 160, 410
    bw, bh = 760, 165
    for idx, (title, desc) in enumerate(boxes):
        col = idx % 2
        row = idx // 2
        x0 = bx + col * (bw + 40)
        y0 = by + row * (bh + 32)
        d.rounded_rectangle([x0, y0, x0 + bw, y0 + bh], radius=18, fill=(248, 250, 249), outline=(226, 232, 240), width=2)
        d.text((x0 + 28, y0 + 26), title, font=get_font(FONT_BOLD, 28), fill=(22, 101, 52))
        d.text((x0 + 28, y0 + 76), desc[:58], font=get_font(FONT_REG, 22), fill=(51, 65, 85))
        if len(desc) > 58:
            d.text((x0 + 28, y0 + 108), desc[58:], font=get_font(FONT_REG, 22), fill=(51, 65, 85))

    d.rounded_rectangle([160, 825, w - 160, 935], radius=18, fill=(240, 253, 244), outline=(134, 239, 172), width=2)
    d.text((195, 848), "GitHub Repo:  https://github.com/briantrivo/geckopay-solana", font=get_font(FONT_MONO, 25), fill=(15, 23, 42))
    d.text((195, 888), "Live Checkout: https://briantrivo.github.io/geckopay-solana/", font=get_font(FONT_MONO, 25), fill=(22, 101, 52))
    img.save(path)


def capture_live_screenshots():
    FRAMES_DIR.mkdir(parents=True, exist_ok=True)
    SCREENSHOTS_DIR.mkdir(parents=True, exist_ok=True)
    draw_intro_card(FRAMES_DIR / "00_intro.png")
    draw_outro_card(FRAMES_DIR / "05_outro.png")

    env = os.environ.copy()
    env["PORT"] = str(PORT)
    print("  -> launching local GeckoPay server...", flush=True)
    server = subprocess.Popen(
        ["node", "src/server.mjs"],
        cwd=str(ROOT),
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        for _ in range(30):
            if server.poll() is not None:
                raise RuntimeError(f"GeckoPay server exited early with code {server.returncode}")
            try:
                with opener.open(f"{BASE_URL}/api/health", timeout=2) as resp:
                    if resp.status == 200:
                        break
            except Exception:
                time.sleep(0.2)
        else:
            raise RuntimeError("GeckoPay server failed to start")
        print("  -> server ready, launching Playwright...", flush=True)

        with sync_playwright() as p:
            browser = None
            for channel in ("msedge", "chrome", None):
                try:
                    kwargs = {"headless": True, "timeout": 15000}
                    if channel:
                        kwargs["channel"] = channel
                    browser = p.chromium.launch(**kwargs)
                    break
                except Exception:
                    continue
            if browser is None:
                raise RuntimeError("No browser available")

            page = browser.new_page(viewport={"width": 1280, "height": 720}, device_scale_factor=1.5)
            page.set_default_timeout(30000)
            page.goto(BASE_URL, wait_until="domcontentloaded")
            page.wait_for_function("() => !document.getElementById('payHero').innerText.includes('Loading') && document.querySelector('#qrHolder svg') !== null")
            page.wait_for_timeout(500)

            # 01: VND Coffee paid in JUP with Green Safety & Scannable QR
            print("  -> capturing 01_checkout_vnd_jup...", flush=True)
            p1 = FRAMES_DIR / "01_checkout_vnd_jup.png"
            page.screenshot(path=str(p1))
            shutil.copy2(p1, SCREENSHOTS_DIR / "01_checkout_vnd_jup.png")

            # 02: Switch to GBP Bookshop, check trending Solana tokens + real Solana wallet balance
            print("  -> capturing 02_liquidity_wallet_check...", flush=True)
            page.click("#preGbp")
            page.fill("#customerWalletInput", "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM")
            page.click("#btnCheckWallet")
            page.click("#btnLoadTrending")
            page.wait_for_function("() => document.getElementById('mBill').innerText.includes('GBP') && !document.getElementById('walletStatusBox').classList.contains('hidden') && document.querySelectorAll('#trendingRow .chip').length >= 3")
            page.wait_for_timeout(500)
            p2 = FRAMES_DIR / "02_liquidity_wallet_check.png"
            page.screenshot(path=str(p2))
            shutil.copy2(p2, SCREENSHOTS_DIR / "02_liquidity_wallet_check.png")

            # 03: Merchant POS Mode with Shareable Link, Scannable QR & Live Solana Action / Blink JSON
            print("  -> capturing 03_merchant_pos_qr...", flush=True)
            page.click("#navPos")
            page.wait_for_function("() => document.querySelector('#posQrHolder svg') !== null && document.getElementById('posBlinkPreview').innerText.includes('actions')")
            page.wait_for_timeout(500)
            p3 = FRAMES_DIR / "03_merchant_pos_qr.png"
            page.screenshot(path=str(p3))
            shutil.copy2(p3, SCREENSHOTS_DIR / "03_merchant_pos_qr.png")

            # 04: Customer Verify on Solana + Expanded Verification Drawer
            print("  -> capturing 04_verify_solana_details...", flush=True)
            page.click("#navPay")
            page.wait_for_timeout(300)
            page.evaluate("document.querySelector('details').open = true;")
            page.click("#btnVerifyPay")
            page.wait_for_function("() => document.getElementById('verifyBox').innerText.includes('Checked Solana RPC')")
            page.wait_for_timeout(400)
            p4 = FRAMES_DIR / "04_verify_solana_details.png"
            page.screenshot(path=str(p4))
            shutil.copy2(p4, SCREENSHOTS_DIR / "04_verify_solana_details.png")

            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill()


SCENES = [
    (
        "00_intro.png",
        "Welcome to GeckoPay, built for the Consumer Apps track of the CoinGecko Long Tail Hackathon on Solana. "
        "GeckoPay lets everyday shoppers pay any local bill using any Solana token they already hold, without touching swap math or confusing jargon.",
    ),
    (
        "01_checkout_vnd_jup.png",
        "Here at Saigon Specialty Coffee, a one hundred fifty thousand Vietnamese Dong bill converts live via CoinGecko FX to five point seven five USDC. "
        "Paying with JUP automatically checks Meteora pool depth and Solana mint authority safety, rendering a real scannable Solana Pay QR code.",
    ),
    (
        "02_liquidity_wallet_check.png",
        "Customers can switch between eleven local currencies, connect or paste any Solana wallet to check live on-chain balance affordability before tapping pay, "
        "and test trending Solana tokens sourced from CoinGecko Onchain with instant slippage protection.",
    ),
    (
        "03_merchant_pos_qr.png",
        "With one click into Merchant Point-of-Sale mode, any shop owner can price goods in their local currency and generate a shareable checkout link, "
        "a scannable QR code, and an official Solana Action Blink manifest.",
    ),
    (
        "04_verify_solana_details.png",
        "Back on checkout, buyers or cashiers verify settlement signatures live against Solana Mainnet-Beta using the payment reference key, "
        "and export a clean itemized receipt attributed to CoinGecko API.",
    ),
    (
        "05_outro.png",
        "GeckoPay ships with fourteen passing tests, live CoinGecko and Solana Mainnet verification, and runs smoothly on GitHub Pages today. "
        "Thank you for watching.",
    ),
]


async def synth_audio():
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    for idx, (_, script_text) in enumerate(SCENES):
        mp3_path = AUDIO_DIR / f"scene_{idx:02d}.mp3"
        comm = edge_tts.Communicate(script_text, "en-US-AndrewNeural", rate="+6%")
        await comm.save(str(mp3_path))


def ffprobe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        text=True,
    ).strip()
    return float(out)


def render_video():
    seg_files = []
    for idx, (img_name, _) in enumerate(SCENES):
        img_path = FRAMES_DIR / img_name
        mp3_path = AUDIO_DIR / f"scene_{idx:02d}.mp3"
        seg_path = FRAMES_DIR / f"seg_{idx:02d}.mp4"
        dur = ffprobe_duration(mp3_path) + 0.5

        cmd = [
            "ffmpeg",
            "-y",
            "-loop",
            "1",
            "-i",
            str(img_path),
            "-i",
            str(mp3_path),
            "-t",
            f"{dur:.2f}",
            "-vf",
            "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-profile:v",
            "high",
            "-tune",
            "stillimage",
            "-r",
            "30",
            "-video_track_timescale",
            "30000",
            "-c:a",
            "aac",
            "-ar",
            "48000",
            "-ac",
            "2",
            "-b:a",
            "192k",
            "-shortest",
            str(seg_path),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        seg_files.append(seg_path)

    concat_list = FRAMES_DIR / "concat.txt"
    concat_list.write_bytes(("\n".join(f"file '{p.as_posix()}'" for p in seg_files)).encode("utf-8"))

    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_list),
            "-c",
            "copy",
            "-movflags",
            "+faststart",
            str(OUTPUT_MP4),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


if __name__ == "__main__":
    print("[1/3] Capturing live UI screenshots + cards...")
    capture_live_screenshots()
    print("[2/3] Synthesizing AI narration...")
    asyncio.run(synth_audio())
    print("[3/3] Rendering 1080p MP4 with ffmpeg...")
    render_video()
    total_dur = ffprobe_duration(OUTPUT_MP4)
    size_mb = OUTPUT_MP4.stat().st_size / (1024 * 1024)
    print(f"DONE: {OUTPUT_MP4} | duration={total_dur:.2f}s | size={size_mb:.2f} MB")

import QRCode from "qrcode";

export async function generateQrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, {
    width: 360,
    margin: 1,
    color: {
      dark: "#070914",
      light: "#ffffff"
    }
  });
}

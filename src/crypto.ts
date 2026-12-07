import { crypto } from "@plugscape/sdk";

/**
 * UTF-8、Base64、MD5 与 AES 全部使用宿主提供的浏览器风格 API 或 SDK 原生接口，
 * 插件不打包第三方加解密库。
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8");
const HEX = "0123456789abcdef";

export function utf8Encode(value: string): Uint8Array {
  return textEncoder.encode(value);
}

export function utf8Decode(bytes: Uint8Array): string {
  return textDecoder.decode(bytes);
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) {
    hex += HEX[byte >> 4] ?? "0";
    hex += HEX[byte & 0x0f] ?? "0";
  }
  return hex;
}

export function bytesToUpperHex(bytes: Uint8Array): string {
  return bytesToHex(bytes).toUpperCase();
}

/** 二进制转 Base64。按 0x2000 分块，避免一次性展开过多参数。 */
export function base64Encode(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x2000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(offset, offset + chunkSize),
    );
  }
  return btoa(binary);
}

/** UTF-8 文本的 Base64，用于播放接口里的 Referer 字段。 */
export function base64EncodeText(value: string): string {
  return base64Encode(utf8Encode(value));
}

/** 站点播放接口使用 URL 安全的 Base64 字母表，且不带 `=` 填充。 */
const BASE64URL_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** 按 URL 安全字母表编码，不带填充。 */
export function base64UrlEncode(bytes: Uint8Array): string {
  let out = "";
  let accumulator = 0;
  let bits = 0;
  for (const byte of bytes) {
    accumulator = (accumulator << 8) | byte;
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      out += BASE64URL_ALPHABET[(accumulator >> bits) & 0x3f];
    }
  }
  if (bits > 0) {
    out += BASE64URL_ALPHABET[(accumulator << (6 - bits)) & 0x3f];
  }
  return out;
}

/** 按 URL 安全字母表解码；出现表外字符时抛错。 */
export function base64UrlDecode(value: string): Uint8Array {
  const bytes: number[] = [];
  let accumulator = 0;
  let bits = 0;
  for (const char of value) {
    const index = BASE64URL_ALPHABET.indexOf(char);
    if (index < 0) {
      throw new Error(`Base64URL 含非法字符：${char}`);
    }
    accumulator = (accumulator << 6) | index;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((accumulator >> bits) & 0xff);
    }
  }
  return Uint8Array.from(bytes);
}

/** 生成随机字节，供播放接口的 UUID 使用。 */
export async function randomBytes(length: number): Promise<Uint8Array> {
  return crypto.randomBytes(length);
}

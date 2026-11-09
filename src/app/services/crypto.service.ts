import { Injectable, signal } from '@angular/core';
import { EncryptedHealthRecord } from '../models/health.models';

/**
 * Client-Side Local Record Encryption Vault
 *
 * SCOPE & TRANSPARENCY DISCLOSURE:
 * - This service provides authenticated client-side AES-GCM 256-bit encryption for exported records.
 * - Key derivation is performed via PBKDF2 with SHA-256 (100,000 iterations) using a cryptographically random 16-byte salt and 12-byte IV.
 * - WHAT THIS ENCRYPTION PROTECTS: Protects the contents of a saved file at rest on your local storage device.
 * - WHAT THIS ENCRYPTION DOES NOT PROTECT: Does not protect public queries made to external reference APIs (e.g., openFDA, PharmGKB),
 *   nor does it replace device security, endpoint hygiene, or secure physical device custody.
 * - No claims of "zero-knowledge architecture", "HIPAA certification", or "unconditional security" are made.
 */
@Injectable({
  providedIn: 'root',
})
export class CryptoVault {
  readonly isEncrypted = signal<boolean>(false);
  readonly currentPassphrase = signal<string>('');
  readonly latestCipherPreview = signal<string>('');
  readonly lastExportTimestamp = signal<string | null>(null);

  private readonly textEncoder = new TextEncoder();
  private readonly textDecoder = new TextDecoder();

  /**
   * Set user-specified passphrase for session
   */
  setPassphrase(passphrase: string): void {
    this.currentPassphrase.set(passphrase);
    this.isEncrypted.set(passphrase.trim().length >= 8);
  }

  /**
   * Generate a cryptographically secure 16-character passphrase
   */
  generateSecurePassphrase(): string {
    const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
    const randomVals = new Uint8Array(16);
    crypto.getRandomValues(randomVals);
    let result = '';
    for (const val of randomVals) {
      result += charset[val % charset.length];
    }
    this.setPassphrase(result);
    return result;
  }

  /**
   * Derive an AES-GCM 256-bit key from a user passphrase and random salt using PBKDF2 (100,000 iterations)
   */
  private async deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
    const rawKey = this.textEncoder.encode(passphrase);
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      rawKey,
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );

    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: salt as unknown as BufferSource,
        iterations: 100000,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Encrypt arbitrary patient or medication state in memory with the active passphrase
   */
  async encryptData<T>(data: T): Promise<EncryptedHealthRecord | null> {
    const pass = this.currentPassphrase();
    if (!pass || pass.trim().length < 8) {
      // Unencrypted in memory; record status
      this.isEncrypted.set(false);
      return null;
    }

    try {
      const record = await this.encryptWithUserPassphrase(data, pass);
      this.latestCipherPreview.set(record.ciphertext.slice(0, 32) + '...');
      this.isEncrypted.set(true);
      return record;
    } catch {
      return null;
    }
  }

  /**
   * Encrypt data locally using AES-GCM with a user-supplied passphrase.
   * Throws an error if passphrase is under 8 characters.
   */
  async encryptWithUserPassphrase<T>(data: T, userPassphrase: string): Promise<EncryptedHealthRecord> {
    if (!userPassphrase || userPassphrase.trim().length < 8) {
      throw new Error('A user passphrase of at least 8 characters is required for local encryption.');
    }

    const jsonString = JSON.stringify(data);
    const plaintextBuffer = this.textEncoder.encode(jsonString);

    // Cryptographically secure random 16-byte salt and 12-byte initialization vector (IV)
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));

    const derivedKey = await this.deriveKey(userPassphrase, salt);

    const ciphertextBuffer = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: iv as unknown as BufferSource,
      },
      derivedKey,
      plaintextBuffer
    );

    this.lastExportTimestamp.set(new Date().toISOString());
    const ciphertextBase64 = this.bufferToBase64(ciphertextBuffer);
    this.latestCipherPreview.set(ciphertextBase64.slice(0, 32) + '...');
    this.isEncrypted.set(true);

    return {
      ciphertext: ciphertextBase64,
      iv: this.bufferToBase64(iv),
      salt: this.bufferToBase64(salt),
      algorithm: 'AES-GCM-256 (PBKDF2-SHA256, 100k iterations)',
      timestamp: new Date().toISOString(),
      version: '2.0.0',
    };
  }

  /**
   * Decrypt a locally encrypted file using the user-supplied passphrase
   */
  async decryptWithUserPassphrase<T>(record: EncryptedHealthRecord, userPassphrase: string): Promise<T> {
    if (!userPassphrase) {
      throw new Error('Passphrase is required to decrypt this record.');
    }

    const salt = this.base64ToBuffer(record.salt);
    const iv = this.base64ToBuffer(record.iv);
    const ciphertext = this.base64ToBuffer(record.ciphertext);

    const derivedKey = await this.deriveKey(userPassphrase, new Uint8Array(salt));

    const decryptedBuffer = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv as unknown as BufferSource,
      },
      derivedKey,
      ciphertext
    );

    const jsonString = this.textDecoder.decode(decryptedBuffer);
    return JSON.parse(jsonString) as T;
  }

  private bufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  private base64ToBuffer(base64: string): ArrayBuffer {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }
}

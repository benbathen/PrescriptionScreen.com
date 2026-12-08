import '@angular/compiler';
import { describe, it, expect } from 'vitest';
import { CryptoVault } from './crypto.service';

describe('CryptoVault Client-Side Security Service', () => {
  it('instantiates and starts with unencrypted state', () => {
    const vault = new CryptoVault();
    expect(vault.isEncrypted()).toBe(false);
    expect(vault.currentPassphrase()).toBe('');
  });

  it('generates secure 16-character passphrases and updates encrypted state', () => {
    const vault = new CryptoVault();
    const passphrase = vault.generateSecurePassphrase();
    expect(passphrase).toHaveLength(16);
    expect(vault.currentPassphrase()).toBe(passphrase);
    expect(vault.isEncrypted()).toBe(true);
  });

  it('sets encrypted flag only when passphrase is at least 8 characters', () => {
    const vault = new CryptoVault();
    vault.setPassphrase('short');
    expect(vault.isEncrypted()).toBe(false);

    vault.setPassphrase('valid-strong-key');
    expect(vault.isEncrypted()).toBe(true);
  });
});

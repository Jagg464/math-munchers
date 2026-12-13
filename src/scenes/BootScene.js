import Phaser from 'phaser';
import { makeTextures } from '../ui/textures.js';

export default class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }
  create() {
    makeTextures(this); // no downloads: everything is generated
    this.scene.start('Start');
  }
}

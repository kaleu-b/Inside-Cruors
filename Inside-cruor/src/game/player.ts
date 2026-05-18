import Phaser from "phaser";
import { mqttService, topicGame, mqttClientId } from "./mqttService";

export class Player extends Phaser.Physics.Arcade.Sprite {

  private direcao: string = "direita";
  private lastMqttPublish: number = 0;
  private mqttPublishInterval: number = 50;
  private room: string;
  private personagem: string;

  // configura animações de cada personagem
  private static CONFIG: Record<string, {
    texture: string;
    scale: number;
    bodySize: [number, number];
    bodyOffset: [number, number];
    anims: Record<string, { start: number; end?: number; frameRate: number; repeat: number }>;
  }> = {
    mago: {
      texture: "aluno",
      scale: 0.30,
      bodySize: [32, 20],
      bodyOffset: [16, 44],
      anims: {
        walk_down:       { start: 130, end: 137, frameRate: 10, repeat: 0  },
        walk_down_idle:  { start: 130, end: 130, frameRate: 0,  repeat: -1 },
        walk_left:       { start: 117, end: 125, frameRate: 10, repeat: 0  },
        walk_left_idle:  { start: 117, end: 117, frameRate: 0,  repeat: -1 },
        walk_right:      { start: 143, end: 151, frameRate: 10, repeat: 0  },
        walk_right_idle: { start: 143,           frameRate: 0,  repeat: -1 },
        walk_up:         { start: 105, end: 112, frameRate: 10, repeat: 0  },
        walk_up_idle:    { start: 105,           frameRate: 0,  repeat: -1 },
      },
    },
    professor: {
      texture: "professor",
      scale: 0.30, // mesmo frameSize (64×64) e mesma altura visível (~57px) → escala idêntica
      bodySize: [32, 20],
      bodyOffset: [16, 44],
      anims: {
        // frames mapeados inspecionando o spritesheet (13 cols, gaps vazios entre direções)
        walk_down:       { start: 130, end: 137, frameRate: 10, repeat: 0  },
        walk_down_idle:  { start: 130, end: 130, frameRate: 0,  repeat: -1 },
        walk_left:       { start: 117, end: 125, frameRate: 10, repeat: 0  },
        walk_left_idle:  { start: 117, end: 117, frameRate: 0,  repeat: -1 },
        walk_right:      { start: 143, end: 151, frameRate: 10, repeat: 0  },
        walk_right_idle: { start: 143,           frameRate: 0,  repeat: -1 },
        walk_up:         { start: 105, end: 112, frameRate: 10, repeat: 0  },
        walk_up_idle:    { start: 105,           frameRate: 0,  repeat: -1 },
      },
    },
  };

  constructor(scene: Phaser.Scene, x: number, y: number, personagem: string, room: string) {
    const cfg = Player.CONFIG[personagem] ?? Player.CONFIG["mago"];
    super(scene, x, y, cfg.texture, 0);

    this.room = room;
    this.personagem = personagem;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.setScale(cfg.scale);
    this.setOrigin(0.5, 1);

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(...cfg.bodySize);
    body.setOffset(...cfg.bodyOffset);

    Object.entries(cfg.anims).forEach(([key, def]) => {
      this.anims.create({
        key,
        frames: this.anims.generateFrameNumbers(cfg.texture, {
          start: def.start,
          end: def.end ?? def.start,
        }),
        frameRate: def.frameRate,
        repeat: def.repeat,
      });
    });
  }

  update(cursors: Phaser.Types.Input.Keyboard.CursorKeys) {
    const speed = 120;
    let vx = 0;
    let vy = 0;

    if (cursors.left?.isDown) {
      vx = -speed;
      this.anims.play("walk_left", true);
      this.direcao = "esquerda";
    } else if (cursors.right?.isDown) {
      vx = speed;
      this.anims.play("walk_right", true);
      this.direcao = "direita";
    }

    if (cursors.up?.isDown) {
      vy = -speed;
      this.anims.play("walk_up", true);
      this.direcao = "cima";
    } else if (cursors.down?.isDown) {
      vy = speed;
      this.anims.play("walk_down", true);
      this.direcao = "baixo";
    }

    if (vx === 0 && vy === 0) {
      switch (this.direcao) {
        case "cima":     this.anims.play("walk_up_idle", true);    break;
        case "baixo":    this.anims.play("walk_down_idle", true);  break;
        case "esquerda": this.anims.play("walk_left_idle", true);  break;
        case "direita":  this.anims.play("walk_right_idle", true); break;
      }
    }

    this.setVelocity(vx, vy);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.velocity.normalize().scale(speed);
    this.setDepth(3);

    const now = Date.now();
    if (now - this.lastMqttPublish >= this.mqttPublishInterval) {
      this.lastMqttPublish = now;
      this.publishMqttState();
    }
  }

  private publishMqttState() {
    if (!mqttService.connected) return;
    mqttService.publish(topicGame(this.room), JSON.stringify({
      type: "player-move",
      player: {
        id: mqttClientId,
        personagem: this.personagem,
        x: this.x,
        y: this.y,
        texture: this.texture.key,
        frame: this.frame.name,
        flip: { x: this.flipX, y: this.flipY },
        animation: this.anims.currentAnim?.key ?? null,
        direcao: this.direcao,
      },
    }));
  }
}
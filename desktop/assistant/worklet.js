// Mikrofon ovozini 16 kHz, 30 ms bo'laklarga yig'ib beradi.
class Cap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(480);
    this.n = 0;
  }
  process(inputs) {
    const ch = inputs[0]?.[0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i];
        if (this.n === 480) {
          this.port.postMessage(this.buf);
          this.buf = new Float32Array(480);
          this.n = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('cap', Cap);

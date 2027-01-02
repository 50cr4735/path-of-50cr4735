"""Yazgı'nın ağırlıklarını uygulamanın okuduğu dosyalara çevirir: voice/speech.bin ve voice/codec.bin.

    python convert.py <yazgi-tts-1 klasörü>        (PyTorch ve modelin kendi yazgi_tts paketi gerekir)

Büyük matrisler satır başına bir ölçekle 8 bite iner; küçükler ve rakam tabloları 32 bit kalır. Sesi tanıtan kayıt bölümü
uygulamaya girmez: her hazır sesin o bölümden çıkan dört vektörü doğrudan yazılır. Dosyanın başında
her satırı "ad tür satır sütun yer" olan bir dizin vardır; boş satırdan sonra veri başlar.
"""

import sys
from pathlib import Path

import numpy as np
import torch

root = Path(sys.argv[1])
sys.path.insert(0, str(root))
from yazgi_tts import YazgiTTS  # noqa: E402
from yazgi_tts.synth import silence  # noqa: E402

tts = YazgiTTS(root, device="cpu")
out = Path(__file__).parent / "voice"


def write(name, tensors):
    index, data, at = [], [], 0
    for key, value in tensors.items():
        value = value.detach().float().numpy()
        value = value.reshape(value.shape[0], -1) if value.ndim > 1 else value.reshape(1, -1)
        rows, cols = value.shape
        if rows * cols >= 1 << 16 and not key.endswith(".table"):
            scale = np.maximum(np.abs(value).max(1, keepdims=True), 1e-9) / 127
            parts, kind = [scale.astype("<f4"), np.rint(value / scale).astype("i1")], "i8"
        else:
            parts, kind = [value.astype("<f4")], "f32"
        raw = b"".join(part.tobytes() for part in parts)
        raw += bytes(-len(raw) % 4)
        index.append(f"{key} {kind} {rows} {cols} {at}\n")
        data.append(raw)
        at += len(raw)
    (out / name).write_bytes("".join(index).encode() + b"\n" + b"".join(data))
    print(name, round((out / name).stat().st_size / 1e6, 1), "MB")


model, codec = tts.model, tts.codec
with torch.no_grad():
    speech = {k: v for k, v in model.state_dict().items() if not k.startswith(("voice.", "spk."))}
    for name, (codes, spk) in tts.voices.items():
        tokens = model.voice(codes[None], torch.ones(1, len(codes), dtype=torch.bool))[0]
        speech[f"voice.{name}"] = tokens + model.spk(spk).view(tokens.shape)
    sound = {k: v for k, v in codec.state_dict().items() if k.startswith(("decoder.", "quantizer.out."))}
    # Komşu üç kareyi yan yana alan giriş süzgeci.
    sound["decoder.inp.weight"] = sound["decoder.inp.weight"].permute(0, 2, 1)
    # Yukarı örnekleyen süzgeç: çıkıştaki her örnek ve kanal için bir satır.
    up = sound["decoder.up.weight"]                            # [giriş, çıkış, 16]
    sound["decoder.up.weight"] = up.permute(2, 1, 0).reshape(-1, up.shape[0])
    sound["silence"] = silence(codec, 0.08, "cpu").float()
write("speech.bin", speech)
write("codec.bin", sound)

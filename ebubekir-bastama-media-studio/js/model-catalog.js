// Public Hugging Face metadata, pinned revisions; no model weights included.
export const MODEL_CATALOG = [
  {
    "id": "onnx-community/whisper-large-v3-ONNX",
    "name": "Whisper Large V3",
    "description": "En yüksek kalite · çok yüksek bellek",
    "revision": "3b6257ad5e67aa523c7c07f4fea04d445eecc4a6",
    "dtype": "q8",
    "files": [
      {
        "path": "config.json",
        "size": 1288
      },
      {
        "path": "generation_config.json",
        "size": 3896
      },
      {
        "path": "preprocessor_config.json",
        "size": 340
      },
      {
        "path": "tokenizer_config.json",
        "size": 282873
      },
      {
        "path": "tokenizer.json",
        "size": 3930645
      },
      {
        "path": "onnx/encoder_model_quantized.onnx",
        "size": 644795348
      },
      {
        "path": "onnx/decoder_model_merged_quantized.onnx",
        "size": 1177130831
      }
    ]
  },
  {
    "id": "onnx-community/whisper-large-v3-turbo",
    "name": "Whisper Large V3 Turbo",
    "description": "Hızlı büyük model · yüksek bellek",
    "revision": "360ebcde2559d60bb474678be3c1de9ef347d01a",
    "dtype": "q8",
    "files": [
      {
        "path": "config.json",
        "size": 1332
      },
      {
        "path": "generation_config.json",
        "size": 3897
      },
      {
        "path": "preprocessor_config.json",
        "size": 340
      },
      {
        "path": "tokenizer_config.json",
        "size": 282843
      },
      {
        "path": "tokenizer.json",
        "size": 2480617
      },
      {
        "path": "onnx/encoder_model_quantized.onnx",
        "size": 644822195
      },
      {
        "path": "onnx/decoder_model_merged_quantized.onnx",
        "size": 439936716
      }
    ]
  },
  {
    "id": "Xenova/whisper-small",
    "name": "Whisper Small",
    "description": "İyi kalite · orta bellek",
    "revision": "2d67713f236afa48a18992566e7647f6ca848e13",
    "dtype": "q8",
    "files": [
      {
        "path": "config.json",
        "size": 2232
      },
      {
        "path": "generation_config.json",
        "size": 3837
      },
      {
        "path": "preprocessor_config.json",
        "size": 339
      },
      {
        "path": "tokenizer_config.json",
        "size": 282683
      },
      {
        "path": "tokenizer.json",
        "size": 2480466
      },
      {
        "path": "onnx/encoder_model_quantized.onnx",
        "size": 92324809
      },
      {
        "path": "onnx/decoder_model_merged_quantized.onnx",
        "size": 156780950
      }
    ]
  },
  {
    "id": "Xenova/whisper-base",
    "name": "Whisper Base",
    "description": "Dengeli · düşük bellek",
    "revision": "64da57285918e20ea79ea5c88eed7197933abaa8",
    "dtype": "q8",
    "files": [
      {
        "path": "config.json",
        "size": 2248
      },
      {
        "path": "generation_config.json",
        "size": 3776
      },
      {
        "path": "preprocessor_config.json",
        "size": 339
      },
      {
        "path": "tokenizer_config.json",
        "size": 282683
      },
      {
        "path": "tokenizer.json",
        "size": 2480466
      },
      {
        "path": "onnx/encoder_model_quantized.onnx",
        "size": 23200850
      },
      {
        "path": "onnx/decoder_model_merged_quantized.onnx",
        "size": 53707539
      }
    ]
  },
  {
    "id": "Xenova/whisper-tiny",
    "name": "Whisper Tiny",
    "description": "En hızlı · en düşük bellek",
    "revision": "5332fcc35e32a33b86612b9a57a89be7906102b1",
    "dtype": "q8",
    "files": [
      {
        "path": "config.json",
        "size": 2248
      },
      {
        "path": "generation_config.json",
        "size": 3716
      },
      {
        "path": "preprocessor_config.json",
        "size": 339
      },
      {
        "path": "tokenizer_config.json",
        "size": 282683
      },
      {
        "path": "tokenizer.json",
        "size": 2480466
      },
      {
        "path": "onnx/encoder_model_quantized.onnx",
        "size": 10124910
      },
      {
        "path": "onnx/decoder_model_merged_quantized.onnx",
        "size": 30727765
      }
    ]
  }
];
export const DEFAULT_MODEL=MODEL_CATALOG[0].id;
export const getModel=id=>MODEL_CATALOG.find(m=>m.id===id)||MODEL_CATALOG[0];
export const modelSize=model=>model.files.reduce((n,f)=>n+f.size,0);
export const modelURL=(model,file)=>`https://huggingface.co/${model.id}/resolve/${model.revision}/${file.path}`;

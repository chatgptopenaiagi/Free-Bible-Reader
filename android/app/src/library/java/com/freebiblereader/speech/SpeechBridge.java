package com.freebiblereader.speech;
/** The native ABI retains its upstream symbol names. */
public final class SpeechBridge {
    static { System.loadLibrary("piper_jni"); }
    public static native long nativeBegin();
    public static native void nativeCancel();
    public static native boolean nativeCanVoice(String data,String voice);
    public static native void nativeShutdown();
    public static native String nativeSynthesize(String provider,String voice,String model,String config,String data,byte[] text,double speed,String output,long token);
}


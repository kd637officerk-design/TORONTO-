package com.billscave.player;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(CaveMediaPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
